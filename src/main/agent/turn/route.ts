// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import { type SdkMessage, engineSlashCommands } from '../messages'
import type { StartTurnParams } from '../types'
import { autoDenial, type PermissionDeniedMsg } from './sdk-frames'
import type { AssistantUsage } from './usage'
import type { ActionTracker, ToolUseBlock, ToolResultBlock } from './actions'
import { TaskEventMapper } from './task-event-mapper'
import { logRefusalFallback, logRefusalNoFallback } from './refusal-logs'
import { NoteMapper } from './note-mapper'
import { LiveFactMapper } from './live-fact-mapper'
import { AccountWallMapper } from './account-wall-mapper'
import { CompactionRouter, type CompactionDeps } from './compaction-router'
import { COMPACT_NOTE_ADD_ON } from '../compact-note-tool'
import { ResultRouter, type ResultDeps } from './result-router'
import type { ThinkingBlock } from './thinking-accumulator'
import { StreamEventRouter } from './stream-event-router'
import { FrameBlocks } from './frame-blocks'
import { recordThinking } from '../../transcript/thinking-sidecar'
import { WorktreeMoves } from './worktree-moves'
import { steerFolded } from './steer-registry'
import { TurnWorkMeter } from './turn-work-meter'

const rlog = logger('agent/turn')

export interface RouterDeps extends ResultDeps {
  params: Pick<
    StartTurnParams,
    | 'subAgentDroppedTokens'
    | 'onWorktreeMove'
    | 'onSubAgentMessage'
    | 'fallbackModel'
  > &
    CompactionDeps['params']
  actions: ActionTracker
  markFirstToken: () => void
  onSdkInit: (agentSessionId: string) => void
  onCommandLifecycle: (state: string, uuid: string) => void
  skillNames: () => ReadonlySet<string>
  onInitSkills?: ((names: string[]) => void) | undefined
}

export class MessageRouter {
  private live = true
  private readonly liveFor = (ofTask: boolean): boolean => this.live || (ofTask && !this.deps.generations.hasPendingTurns())
  private readonly droppedTypes = new Set<string>()
  private readonly droppedSubtypes = new Set<string>()

  private readonly tasks: TaskEventMapper
  private readonly notes: NoteMapper
  private readonly facts: LiveFactMapper
  private readonly walls: AccountWallMapper
  private readonly compaction: CompactionRouter
  private readonly result: ResultRouter
  private readonly stream: StreamEventRouter
  private readonly moves: WorktreeMoves
  private readonly work = new TurnWorkMeter()
  private readonly blocks = new FrameBlocks()
  private agentSessionId = ''
  private readonly systemRoutes = new Map<string, (msg: SdkMessage) => void>([
    ['init', (m) => this.onInit(m)],
    ['commands_changed', (m) => this.emitCommandsChanged(m)],
    ['permission_denied', (m) => this.handleAutoDenial(m as unknown as PermissionDeniedMsg)],
    ['compact_boundary', (m) => this.compaction.onBoundary(m)],
    ['status', (m) => this.onStatus(m)]
  ])

  public constructor(private readonly deps: RouterDeps) {
    this.tasks = new TaskEventMapper(
      deps.emit,
      deps.sessionId,
      (id) => deps.params.subAgentDroppedTokens?.(id) ?? 0,
      {
        onWake: (wake) => void (deps.generations.noteWake(wake) && this.work.woke()),
        onAgentEnd: (id, ms) => deps.params.onSubAgentMessage?.({ type: 'system', subtype: 'agent_end', parent_tool_use_id: id, duration_ms: ms })
      }
    )
    this.notes = new NoteMapper(deps.emit, deps.sessionId, () => deps.generations.currentTurnId())
    this.facts = new LiveFactMapper(
      deps.emit,
      deps.sessionId,
      () => deps.generations.currentTurnId(),
      () => this.stream.thinkingItemId()
    )
    this.walls = new AccountWallMapper(deps.emit, deps.sessionId)
    this.compaction = new CompactionRouter(deps)
    this.result = new ResultRouter(deps, () => this.walls.consumeRejected(), this.work)
    this.moves = new WorktreeMoves((to) => deps.params.onWorktreeMove?.(to))
    this.stream = new StreamEventRouter({
      emit: deps.emit,
      sessionId: deps.sessionId,
      generations: deps.generations,
      meter: deps.meter,
      actions: deps.actions,
      markFirstToken: deps.markFirstToken,
      isLive: () => this.live,
      reopen: () => this.resume()
    })
  }

  private get sessionId(): string {
    return this.deps.sessionId
  }

  public suspend(): void {
    this.live = false
  }

  public resume(): boolean {
    const wasSuspended = !this.live
    this.live = true
    return wasSuspended
  }

  public streamingPartial(): { id: string; text: string } {
    return this.stream.partial()
  }

  public onCompactSummary(summary: string): void {
    this.compaction.onSummary(summary)
  }

  public openingPrompt(): string | undefined {
    return this.work.openingPrompt()
  }

  public route(msg: SdkMessage): void {
    this.work.observe(msg)
    if (msg.type === 'user' && (msg as { isReplay?: boolean }).isReplay === true) return
    const parentToolUseId = (msg as { parent_tool_use_id?: string | null }).parent_tool_use_id
    if (parentToolUseId && (msg.type === 'assistant' || msg.type === 'user'))
      this.captureSubAgentFrame(msg, parentToolUseId)

    switch (msg.type) {
      case 'system':
        return this.handleSystem(msg)
      case 'result':
        return this.result.onResult(msg)
      case 'stream_event':
        return this.stream.route(msg)
      case 'assistant':
        return this.handleAssistant(msg)
      case 'user':
        return this.handleUser(msg)
      case 'command_lifecycle':
        return this.handleCommandLifecycle(msg)
      case 'conversation_reset':
        if (this.live) this.deps.emit({ type: 'conversation.reset', sessionId: this.sessionId })
        return
      default:
        return this.handleUnhandledTopLevel(msg)
    }
  }

  private captureSubAgentFrame(msg: SdkMessage, parentToolUseId: string): void {
    this.deps.params.onSubAgentMessage?.(msg)
    if (msg.type !== 'assistant') return
    const model = (msg.message as { model?: string } | undefined)?.model
    const agentId = (msg as { agent_id?: string }).agent_id
    if (model) this.tasks.observeSubAgentModel(parentToolUseId, model, agentId)
  }

  private handleCommandLifecycle(msg: SdkMessage): void {
    const { state, command_uuid } = msg as unknown as { state?: string; command_uuid?: string }
    if (state && command_uuid) this.deps.onCommandLifecycle(state, command_uuid)
    if (state !== 'started') return
    const folded = this.deps.generations.foldByUuid(command_uuid)
    if (folded) this.deps.emit(steerFolded(this.sessionId, folded))
  }

  private handleUnhandledTopLevel(msg: SdkMessage): void {
    if (this.walls.routeTopLevel(msg.type, msg)) return
    if (this.facts.routeTopLevel(msg.type, msg, this.live)) return
    if (!this.droppedTypes.has(msg.type)) {
      this.droppedTypes.add(msg.type)
      rlog.info(`[${this.sessionId.slice(0, 8)}] unhandled top-level SDK frame dropped: ${msg.type}`)
    }
  }

  private handleSystem(msg: SdkMessage): void {
    const sub = (msg as { subtype?: string }).subtype ?? ''
    const own = this.systemRoutes.get(sub)
    if (own) return own(msg)
    if (this.tasks.routeSystem(msg, this.liveFor(true))) return
    if (this.facts.routeSystem(sub, msg, this.live)) return
    if (sub === 'model_refusal_fallback') {
      logRefusalFallback(this.sessionId, msg)
      if (this.live) this.deps.actions.sweepEarlyOpen()
    } else if (sub === 'model_refusal_no_fallback') {
      logRefusalNoFallback(this.sessionId, msg)
      this.result.noteRefusal()
    }
    if (this.notes.routeSystem(sub, msg, this.live)) return
    if (this.walls.routeSystem(sub, msg, this.live)) return
    if (sub && !this.droppedSubtypes.has(sub)) {
      this.droppedSubtypes.add(sub)
      rlog.info(`[${this.sessionId.slice(0, 8)}] unhandled system subtype dropped: ${sub}`)
    }
  }

  private onStatus(msg: SdkMessage): void {
    if ((msg as { status?: unknown }).status) this.deps.generations.markHeadTaken()
    this.facts.onStatus(msg, this.live)
    this.compaction.onStatus(msg, this.live)
  }

  private onInit(msg: SdkMessage): void {
    if (msg.session_id) {
      this.agentSessionId = msg.session_id
      this.deps.onSdkInit(msg.session_id)
      rlog.debug(`[${this.sessionId.slice(0, 8)}] init agentSessionId=${msg.session_id.slice(0, 8)}`)
    }
    const skills = (msg as { skills?: string[] }).skills
    if (skills) this.deps.onInitSkills?.(skills)
    const plugins = (msg as { plugins?: Array<{ source?: string }> }).plugins
    const on = plugins?.filter((p) => !p.source?.endsWith('@builtin') && p.source !== `${COMPACT_NOTE_ADD_ON}@inline`).length
    if (on !== undefined) this.deps.emit({ type: 'session.plugins', sessionId: this.sessionId, on })
  }

  private emitCommandsChanged(msg: SdkMessage): void {
    if (!this.live) return
    const commands = engineSlashCommands(msg.commands ?? [], this.deps.skillNames())
    this.deps.emit({ type: 'commands.updated', sessionId: this.sessionId, commands })
  }

  private handleAutoDenial(m: PermissionDeniedMsg): void {
    rlog.info(
      `[${this.sessionId.slice(0, 8)}] auto-denied ${m.tool_name}${m.agent_id ? ` (subagent ${m.agent_id})` : ''} type=${m.decision_reason_type ?? '?'}`
    )
    if (this.liveFor(!!m.agent_id)) this.deps.emit({ type: 'permission.autodenied', sessionId: this.sessionId, denial: autoDenial(m) })
  }

  private handleAssistant(msg: SdkMessage): void {
    const parentId = (msg as { parent_tool_use_id?: string | null }).parent_tool_use_id ?? undefined
    this.recordUsage(msg, parentId)
    const banked = parentId ? [] : this.settleTopLevelFrame(msg)
    for (const { block, itemId, note, streamed } of this.blocks.read(msg, banked)) {
      if (block.type === 'text' && typeof block.text === 'string') this.settleText(block.text, parentId, msg.error)
      if (note) this.settleNote(block.thinking ?? '', parentId, itemId, streamed)
      else if (block.type === 'thinking') this.settleThinkingBlock(block.thinking ?? '', parentId, itemId, streamed)
      if (block.type === 'tool_use') this.settleToolUse(block as ToolUseBlock, parentId)
    }
  }

  private recordUsage(msg: SdkMessage, parentId: string | undefined): void {
    const au = (msg.message as { usage?: AssistantUsage } | undefined)?.usage
    if (typeof au?.input_tokens !== 'number') return
    const fresh = this.deps.usage.recordCall(au, !!parentId, (msg.message as { id?: string } | undefined)?.id)
    if (parentId || !fresh) return
    this.deps.meter.onTopLevelAssistant(au, (msg.message as { model?: string } | undefined)?.model)
    this.deps.meter.emitLiveContext()
  }

  private settleText(text: string, parentId: string | undefined, error: string | undefined): void {
    if (!parentId) this.deps.generations.setLastAssistantText(text)
    else if (text.trim() && this.liveFor(!!parentId)) this.tasks.emitSubAgentText(parentId, text, error)
  }

  private settleToolUse(use: ToolUseBlock, parentId: string | undefined): void {
    if (!parentId) this.moves.observeToolUse(use.id, use.name)
    if (!this.liveFor(!!parentId)) return
    this.tasks.observeToolUse(use.id, use.input, parentId)
    this.deps.actions.onToolUse(use, parentId)
  }

  private settleThinkingBlock(text: string, parentId: string | undefined, itemId: string, streamed: boolean): void {
    if (streamed || !text.trim() || !this.liveFor(!!parentId)) return
    const { sessionId } = this
    const turnId = this.deps.generations.currentTurnId()
    this.deps.emit({ type: 'thinking', sessionId, turnId, text, itemId, ...(parentId ? { parentId } : {}) })
  }

  private settleNote(text: string, parentId: string | undefined, itemId: string, streamed: boolean): void {
    if (parentId) this.settleText(text, parentId, undefined)
    else if (!streamed) this.stream.showWhole(text, itemId)
  }

  private settleTopLevelFrame(msg: SdkMessage): ThinkingBlock[] {
    if (msg.message?.content?.length) this.deps.generations.markHeadProduced()
    const blocks = this.stream.settleThinking()
    for (const { ordinal, text, ms } of blocks) recordThinking(this.agentSessionId, { messageId: msg.message?.id ?? '', thinkingOrdinal: ordinal, text, ms })
    return blocks
  }

  private handleUser(msg: SdkMessage): void {
    const content = msg.message?.content
    if (!Array.isArray(content)) return
    const { tool_use_result: toolUseResult } = msg as { tool_use_result?: unknown }
    for (const block of content) {
      if (block.type !== 'tool_result') continue
      const result = block as ToolResultBlock
      this.moves.onToolResult(result.tool_use_id, result.is_error, toolUseResult)
      this.tasks.onToolResult(result.tool_use_id)
      this.deps.actions.onToolResult(result, toolUseResult)
    }
  }
}
