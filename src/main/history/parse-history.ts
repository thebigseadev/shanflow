// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CompactFacts, HistoryItem, PlanStep, WakeTask } from '@shared/protocol'
import { isSessionStart } from '@shared/tool-kind'
import { AgentNames } from '../agent-names'
import { extractText, isToolDenial } from '../tool-format'
import { toolCard, toolResult } from '../tool-card'
import { heldSendId, sentMark } from '../message-card'
import {
  TaskPlanAccumulator,
  MessageBlocks,
  type MessageBlock,
  blockItemId,
  claudeAuthReason,
  claudeFailure,
  claudeFailureWords,
  classifyQueuedCommandFrame,
  classifyUserFrame,
  type ClassifiedUserFrame,
  TurnWorkTally,
  dedupeTranscriptFrames,
  frameAt as parseAt,
  isKeptCopy,
  parseWorkflowMeta,
  pruneDeadBranches,
  stopPlanItem,
  answeredQuestionItem,
  reportItemId,
} from '../transcript'
import type { PlanDecisionEntry } from '../transcript/plan-decision-sidecar'
import type { FrameContentBlock, TranscriptFrame } from './transcript-frame'
import type { AnsweredQuestionEntry, LateSendEntry } from '../ports'
import { diffFromToolUse } from './history-diff'
import { ReplayEnds } from './replay-ends'
import { HeldPrompts } from './held-prompts'
import { LateAnswers } from './late-answers'
import { parseQuestions } from '../session/gates/question-broker'
import { promptId, promptItem } from './prompt-item'
import { hydrateThinking, type ThinkingSidecar } from '../transcript/thinking-sidecar'

export const MAX_HISTORY = 2000

const isEngineFiller = (obj: TranscriptFrame): boolean =>
  obj.type === 'assistant' && obj.message?.model === '<synthetic>' && !obj.isApiErrorMessage && obj.error === undefined

export interface ParseHistoryOpts {
  partials?: Record<string, string>
  sidecar?: ThinkingSidecar
  deadRoots?: string[]
  planDecisions?: Map<string, PlanDecisionEntry>
  answered?: Map<string, AnsweredQuestionEntry>
  lateSends?: Map<string, LateSendEntry>
  cwd?: string
}

type ReplaySidecars = Required<Omit<ParseHistoryOpts, 'deadRoots' | 'cwd'>>

export function parseHistory(raw: string, opts: ParseHistoryOpts = {}): HistoryItem[] {
  return drain(replaySteps(dedupeTranscriptFrames(raw), opts))
}

function drain<T>(steps: Generator<unknown, T>): T {
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
  }
}

export function* replaySteps(frames: TranscriptFrame[], opts: ParseHistoryOpts): Generator<void, HistoryItem[]> {
  const state = new ReplayState(
    {
      partials: opts.partials ?? {},
      sidecar: opts.sidecar ?? new Map(),
      planDecisions: opts.planDecisions ?? new Map(),
      answered: opts.answered ?? new Map(),
      lateSends: opts.lateSends ?? new Map()
    },
    opts.cwd
  )
  const handlers: Record<string, (obj: TranscriptFrame) => void> = {
    user: (obj) => state.onUserFrame(obj),
    assistant: (obj) => state.onAssistantFrame(obj),
    attachment: (obj) => state.onAttachmentFrame(obj),
    system: (obj) => state.onSystemFrame(obj),
    'queue-operation': (obj) => state.onQueueFrame(obj)
  }
  for (const obj of pruneDeadBranches(frames, opts.deadRoots ?? [])) {
    if (!isEngineFiller(obj) && !isKeptCopy(obj)) handlers[obj.type ?? '']?.(obj)
    yield
  }
  state.finish()
  return state.items
}

class ReplayState {
  public readonly items: HistoryItem[] = []
  private readonly actionIndex = new Map<string, number>()
  private readonly toolUseAt = new Map<string, number>()
  private readonly workflowPhases = new Map<string, number>()
  private readonly plan = new TaskPlanAccumulator()
  private readonly agentNames = new AgentNames()
  private readonly ends = new ReplayEnds()
  private readonly held = new HeldPrompts()
  private readonly lateAnswers: LateAnswers
  private planIdx = -1
  private readonly exitPlanIds = new Set<string>()
  private readonly blocks = new MessageBlocks()
  private lastMessageId = ''
  private boundary: CompactFacts | undefined
  private work: { userIdx: number; tally: TurnWorkTally } | null = null

  public constructor(
    private readonly sidecars: ReplaySidecars,
    private readonly cwd?: string
  ) {
    this.lateAnswers = new LateAnswers(sidecars.answered, this.items)
  }

  private onThinkingBlock(block: FrameContentBlock, messageId: string, { id, note, thinkingOrdinal }: MessageBlock, at: number | undefined): void {
    const { text, ms } = hydrateThinking(block, this.sidecars.sidecar, messageId, thinkingOrdinal)
    if (!text.trim()) return
    if (note) return this.pushNote(id, text, at)
    this.items.push({ kind: 'thinking', id, text, ...(ms > 0 ? { durationMs: ms } : {}) })
  }

  private pushNote(id: string, text: string, at: number | undefined): void {
    const last = this.items.at(-1)
    if (last?.kind === 'thinking' && last.text === text) this.items.pop()
    this.pushAssistant(id, text, at)
  }

  public onUserFrame(obj: TranscriptFrame): void {
    const at = parseAt(obj)
    const sent = classifyUserFrame(obj)
    if (!sent) return
    const frame = this.lateAnswers.settle(sent, at)
    const held = this.held.take()
    for (const block of frame.toolResults) this.onToolResult(obj, block)
    switch (frame.kind) {
      case 'compact-summary':
        if (frame.text.trim()) this.pushAssistant(String(obj.uuid), frame.text, at, this.boundary ?? {})
        this.boundary = undefined
        break
      case 'local-command':
        this.settleWork()
        break
      case 'interrupt':
        this.ends.onInterrupt(false)
        this.onStop(obj, at)
        break
      case 'prompt':
      case 'approval':
        this.onPrompt(frame, obj, at, held)
        break
      case 'wake':
        this.pushWake(frame.handedBack ? this.ends.onHandBack(frame.handedBack) : this.ends.onWake(frame.wake!), String(obj.uuid), at)
        break
      case 'tool-denial':
        if (this.ends.onInterrupt(true)) this.onStop(obj, at)
        else this.touchWork(at)
        break
      case 'carried':
        this.items.push({ kind: 'carried', id: String(obj.uuid), ...frame.carry! })
        break
      default:
        this.touchWork(at)
    }
  }

  private onStop(obj: TranscriptFrame, at: number | undefined): void {
    this.touchWork(at)
    this.restorePartial(obj.interruptedMessageId, typeof obj.message?.content === 'string' ? at : undefined)
    this.items.push({ kind: 'notice', id: String(obj.uuid), notice: { kind: 'stopped' } })
    stopPlanItem(this.items[this.planIdx])
  }

  private onPrompt(frame: ClassifiedUserFrame, obj: TranscriptFrame, at: number | undefined, held: boolean): void {
    const id = promptId(obj)
    if (frame.carried) {
      this.settleWork()
      this.items.push(promptItem(frame.carried, at, reportItemId(id)))
    }
    const opensTurn = !held || !this.work
    if (frame.kind === 'prompt') this.pushPrompt(frame, obj, at, opensTurn)
    else this.openRowlessWork(at, opensTurn)
    frame.framed?.forEach((app, n) => this.items.push(promptItem(app, at, `${id}:${n + 1}`)))
    if (frame.framed && this.work) this.work.userIdx = this.items.length - 1
  }

  private openRowlessWork(at: number | undefined, opensTurn: boolean): void {
    if (!opensTurn) return this.touchWork(at)
    this.settleWork()
    this.work = { userIdx: -1, tally: new TurnWorkTally(at) }
  }

  public onAttachmentFrame(obj: TranscriptFrame): void {
    this.ends.onAttachment(obj)
    const sent = classifyQueuedCommandFrame(obj)
    const frame = sent && this.lateAnswers.settle(sent, parseAt(obj))
    if (frame?.kind === 'prompt') this.pushPrompt(frame, obj, parseAt(obj))
  }

  public onQueueFrame(obj: TranscriptFrame): void {
    this.held.onQueue(obj)
    if (obj.operation === 'enqueue') this.ends.onQueued(obj.content)
  }

  public onAssistantFrame(obj: TranscriptFrame): void {
    this.held.onReply()
    const content = obj.message?.content
    if (!Array.isArray(content)) return
    const at = parseAt(obj)
    const messageId = typeof obj.message?.id === 'string' ? obj.message.id : ''
    this.lastMessageId = messageId
    this.work?.tally.reply(obj.message, at)
    const owner = messageId || String(obj.uuid)
    for (const block of content) {
      const next = this.blocks.next(owner, block?.type)
      if (block?.type === 'thinking') {
        this.onThinkingBlock(block, messageId, next, at)
      } else if (block?.type === 'text' && typeof block.text === 'string') {
        if (block.text.trim()) this.pushText(next.id, obj, block.text, at)
      } else if (block?.type === 'tool_use') {
        this.onToolUse(block, at)
      }
    }
  }

  private emitPlanDecision(id: string, block: FrameContentBlock): void {
    this.exitPlanIds.add(id)
    const entry = this.sidecars.planDecisions.get(id)
    if (!entry) return
    const plan = typeof block.input?.plan === 'string' ? block.input.plan : ''
    const record = { plan, mode: entry.mode, resolution: entry.resolution, at: entry.at }
    this.items.push({ kind: 'plan-decision', id: `${id}:decision`, record })
  }

  private ownRecord(name: string, id: string, block: FrameContentBlock): boolean {
    if (name === 'ExitPlanMode') {
      this.emitPlanDecision(id, block)
      return true
    }
    const answered = name === 'AskUserQuestion' ? this.sidecars.answered.get(id) : undefined
    if (answered) this.items.push(answeredQuestionItem(answered))
    return answered !== undefined
  }

  private onToolUse(block: FrameContentBlock, at: number | undefined): void {
    const name = block.name ?? ''
    const id = block.id ?? ''
    if (at !== undefined) this.toolUseAt.set(id, at)
    this.notePhases(name, id, block.input?.script)
    if (this.ownRecord(name, id, block)) return
    const plan = this.plan.onToolUse(name, id, block.input)
    if (plan.handled) {
      if (plan.steps) this.setPlan(plan.steps, id)
      return
    }
    this.agentNames.onToolUse(name, id, block.input)
    this.ends.onToolUse(name, id, block.input)
    const diff = diffFromToolUse(name, block.input, this.cwd)
    const { card, output } = toolCard(name, id, block.input, this.agentNames.resolve)
    card.status = 'done'
    if (diff) card.resultLabel = `+${diff.additions} −${diff.deletions}`
    this.items.push({
      kind: 'action', id, card, output,
      ...(diff !== undefined ? { diff } : {})
    })
    this.actionIndex.set(id, this.items.length - 1)
    if (name === 'AskUserQuestion') this.lateAnswers.onQuestion(id, this.items.length - 1, parseQuestions(block.input ?? {}))
  }

  private onToolResult(obj: TranscriptFrame, block: FrameContentBlock): void {
    if (this.exitPlanIds.has(block.tool_use_id ?? '')) return
    const plan = this.plan.onToolResult(block.tool_use_id ?? '', obj.toolUseResult, block.content, block.is_error === true)
    if (plan.handled) {
      if (plan.steps) this.setPlan(plan.steps, block.tool_use_id ?? '')
      return
    }
    this.agentNames.onToolResult(block.tool_use_id ?? '', extractText(block.content))
    applyResult(this.items, this.actionIndex, block, isToolDenial(obj.toolUseResult))
    this.markSent(block, parseAt(obj))
    const action = this.items[this.actionIndex.get(block.tool_use_id ?? '') ?? -1]
    const denied = this.ends.onToolResult(block, obj.toolUseResult, action?.kind === 'action' ? action.card : undefined)
    if (denied) this.items.push(denied)
  }

  private markSent(block: FrameContentBlock, at: number | undefined): void {
    const item = this.items[this.actionIndex.get(block.tool_use_id ?? '') ?? -1]
    if (item?.kind !== 'action') return
    if (isSessionStart(item.card.tool)) {
      if (at !== undefined) item.sent = { at }
      return
    }
    if (item.card.kind !== 'message') return
    const text = extractText(block.content)
    const late = this.sidecars.lateSends.get(heldSendId(text) ?? '')
    if (late) {
      item.card.resultLabel = 'sent'
      item.sent = { ...late }
      return
    }
    if (item.card.resultLabel !== 'sent' && item.card.resultLabel !== 'queued') return
    item.sent = { ...(at !== undefined ? { at } : {}), ...sentMark(text) }
  }

  private pushPrompt(
    frame: NonNullable<ReturnType<typeof classifyUserFrame>>,
    obj: TranscriptFrame,
    at: number | undefined,
    opensTurn = false
  ): void {
    const last = this.items[this.items.length - 1]
    if (frame.onlyImages && last?.kind === 'user') {
      last.text = `${last.text}\n${frame.text}`
      return
    }
    if (opensTurn) this.settleWork()
    const item = promptItem(frame, at, promptId(obj))
    if (typeof obj.uuid === 'string') item.checkpointUuid = obj.uuid
    this.items.push(item)
    if (opensTurn) this.openWork(at)
    else if (this.work) {
      this.work.userIdx = this.items.length - 1
      this.touchWork(at)
    }
  }

  private pushWake(woke: WakeTask[], id: string, at: number | undefined): void {
    if (!woke.length) return
    const tasks = woke.map((t) => this.timedWake(t, at))
    const last = this.items[this.items.length - 1]
    if (last?.kind === 'wake') {
      last.tasks.push(...tasks)
      return
    }
    this.settleWork()
    this.items.push({ kind: 'wake', id, tasks, ...(at !== undefined ? { at } : {}) })
    this.openWork(at)
  }

  private notePhases(tool: string, id: string, script: unknown): void {
    if (tool === 'Workflow' && typeof script === 'string') this.workflowPhases.set(id, parseWorkflowMeta(script).phases.length)
  }

  private timedWake(t: WakeTask, at: number | undefined): WakeTask {
    const start = t.toolUseId ? this.toolUseAt.get(t.toolUseId) : undefined
    const phases = t.toolUseId ? this.workflowPhases.get(t.toolUseId) : undefined
    const timed = t.durationMs !== undefined || start === undefined || at === undefined ? t : { ...t, durationMs: at - start }
    return phases ? { ...timed, phases } : timed
  }

  private openWork(at: number | undefined): void {
    this.planIdx = -1
    this.work = { userIdx: this.items.length - 1, tally: new TurnWorkTally(at) }
  }

  private touchWork(at: number | undefined): void {
    this.work?.tally.touch(at)
  }

  private settleWork(): void {
    const item = this.work && this.items[this.work.userIdx]
    const work = this.work?.tally.work()
    this.work = null
    if (work && (item?.kind === 'user' || item?.kind === 'wake')) item.work = work
  }

  public finish(): void {
    this.settleWork()
  }

  private setPlan(steps: PlanStep[], toolUseId: string): void {
    const cur = this.items[this.planIdx]
    if (cur?.kind === 'plan') cur.steps = steps
    else this.planIdx = this.items.push({ kind: 'plan', id: `${toolUseId}:plan`, steps }) - 1
  }

  private pushText(id: string, obj: TranscriptFrame, text: string, at: number | undefined): void {
    if (!obj.isApiErrorMessage && obj.error === undefined) return this.pushAssistant(id, text, at)
    const wall = obj.error === 'rate_limit' && !text.startsWith('API Error') ? { planLimit: true as const } : {}
    const failure = claudeFailure(text)
    this.items.push({ kind: 'notice', id, notice: { kind: 'failed', failure, ...(failure === 'auth' && { authReason: claudeAuthReason(text) }), message: claudeFailureWords(text), ...wall } })
    stopPlanItem(this.items[this.planIdx])
  }


  private pushAssistant(id: string, text: string, at?: number, compact?: CompactFacts): void {
    const item: HistoryItem = { kind: 'assistant', id, text, ...(at !== undefined ? { at } : {}) }
    this.items.push(compact ? { ...item, compact } : item)
  }

  public onSystemFrame(obj: TranscriptFrame): void {
    if (obj.subtype !== 'compact_boundary') return
    const facts = replayedCompaction(obj.compactMetadata)
    this.boundary = typeof obj.uuid === 'string' ? { ...facts, checkpointUuid: obj.uuid } : facts
  }

  private restorePartial(interruptedMessageId: unknown, at?: number): void {
    const messageId = typeof interruptedMessageId === 'string' ? interruptedMessageId : this.lastMessageId
    this.lastMessageId = ''
    const written = this.blocks.count(messageId)
    const id = blockItemId(messageId, written)
    const text = this.sidecars.partials[id] ?? (written ? undefined : this.sidecars.partials[messageId])
    if (text) this.pushAssistant(id, text, at)
  }
}

function applyResult(
  items: HistoryItem[],
  actionIndex: Map<string, number>,
  block: FrameContentBlock,
  denied: boolean
): void {
  const idx = actionIndex.get(block.tool_use_id ?? '')
  if (idx === undefined) return
  const item = items[idx]
  if (!item || item.kind !== 'action') return
  const { patch, output } = toolResult(item.card.kind, block, denied, !!item.output)
  delete item.card.resultLabel
  Object.assign(item.card, patch)
  item.output += output
}

function replayedCompaction(meta: TranscriptFrame['compactMetadata']): CompactFacts | undefined {
  if (!meta) return undefined
  const { trigger, preTokens } = meta
  if (typeof preTokens !== 'number' && trigger !== 'auto') return undefined
  return {
    ...(trigger === 'auto' ? { initiator: 'auto' as const } : {}),
    ...(typeof preTokens === 'number' ? { preTokens } : {})
  }
}
