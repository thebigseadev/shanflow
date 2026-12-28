// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CanUseTool, HookCallbackMatcher, Query } from '@anthropic-ai/claude-agent-sdk'
import { logger } from '../../platform/logger'
import { NOT_RUN_YET } from '../../prompts/sent-now'
import type { SdkMessage } from '../messages'
import { asTaskFrame } from './sdk-frames'

const tlog = logger('agent/turn')

const STEPS_ASIDE = /^(mcp__|WebFetch$|WebSearch$)/

const SET_ASIDE = { behavior: 'deny', message: NOT_RUN_YET, interrupt: false } as const

export class SendNow {
  private readonly open = new Map<string, string>()
  private readonly cards = new Set<AbortController>()
  private pressed = false
  private reply: string | undefined

  public constructor(private readonly handle: () => Query | undefined) {}

  public observe(msg: SdkMessage): void {
    if ((msg as { parent_tool_use_id?: string | null }).parent_tool_use_id) return
    if (msg.type === 'result') this.open.clear()
    if (msg.type === 'result' || msg.event?.type === 'message_start' || this.opensReply(msg)) this.pressed = false
    this.noteCalls(msg)
    const task = asTaskFrame(msg)
    if (this.pressed && task?.subtype === 'task_started' && task.tool_use_id && this.open.has(task.tool_use_id)) this.move(task.tool_use_id)
  }

  public openSteps(): string[] {
    return [...this.open.keys()]
  }

  public atStep(): boolean {
    const [first, ...behind] = this.open.values()
    if (first === undefined) return false
    return behind.length > 0 || this.cards.size > 0 || !STEPS_ASIDE.test(first)
  }

  public press(): void {
    this.pressed = true
    for (const card of this.cards) card.abort('set-aside')
    for (const id of this.open.keys()) this.move(id)
  }

  public readonly holdBack: HookCallbackMatcher = {
    hooks: [
      async (input) =>
        input.hook_event_name === 'PreToolUse' && this.pressed && !input.agent_id
          ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: NOT_RUN_YET } }
          : { continue: true }
    ]
  }

  public closingCards(ask: CanUseTool): CanUseTool {
    return async (name, input, options) => {
      if (options.agentID !== undefined || name === 'SandboxNetworkAccess') return ask(name, input, options)
      if (this.pressed) return SET_ASIDE
      const card = new AbortController()
      this.cards.add(card)
      try {
        const reply = await ask(name, input, { ...options, signal: AbortSignal.any([options.signal, card.signal]) })
        return card.signal.aborted && reply?.behavior === 'deny' ? SET_ASIDE : reply
      } finally {
        this.cards.delete(card)
      }
    }
  }

  private noteCalls(msg: SdkMessage): void {
    const content = msg.message?.content
    for (const b of Array.isArray(content) ? content : []) {
      if (b.type === 'tool_use' && b.id) this.open.set(b.id, b.name ?? '')
      if (b.type === 'tool_result' && b.tool_use_id) this.open.delete(b.tool_use_id)
    }
  }

  private opensReply(msg: SdkMessage): boolean {
    if (msg.type !== 'assistant' || msg.message?.id === this.reply) return false
    this.reply = msg.message?.id
    return true
  }

  private move(id: string): void {
    void this.handle()
      ?.backgroundTasks(id)
      .catch((err: unknown) => tlog.warn('Send now could not move a step to the background', err))
  }
}
