// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PlanStep } from '@shared/protocol'
import { logger } from '../platform/logger'
import { asyncQuestionEvent, isAsyncQuestion, type AgentMessage } from './async-questions'
import { CardSettlement } from './card-settlement'
import { cardsFor, completionsFor } from './cards'
import type { CommandOutputSink, TurnUsageMeterPort } from './m3-seams'
import { completionEvents, lateCompletionEvents, noticeText, planSteps, reconnectEvents } from './normalize-events'
import { partialKey } from './replay'
import { isOwnReply } from './user-messages'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ThreadTokenUsage } from './server/protocol/v2/ThreadTokenUsage'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'

export interface NormalizerCtx {
  sessionId: string
  turnId: string
  cwd: string
  fold?: ((clientId: string | null) => string | undefined) | undefined
  usage?: TurnUsageMeterPort | undefined
  outputs?: CommandOutputSink | undefined
  initiator?: 'manual' | undefined
  ownMessage?: (() => void) | undefined
}

interface StreamingAnswer {
  itemId: string
  codexTurnId: string
}

const log = logger('codex')

export class LiveNormalizer {
  private readonly cards = new CardSettlement()
  private readonly streamed = new Map<string, string>()
  private readonly fills: number[] = []
  private streaming: StreamingAnswer | undefined
  private suspended = false
  private wasCompacted = false
  private reasoningShown: string | undefined
  private lastFold: string | undefined
  private lastStarted: string | undefined

  public constructor(private readonly ctx: NormalizerCtx) {}

  public get compacted(): boolean {
    return this.wasCompacted
  }

  public get foldedPrompt(): string | undefined {
    return this.lastFold
  }

  public accept(n: ServerNotification): AgentEvent[] {
    const notice = noticeText(n)
    if (notice !== undefined) {
      log.info(`notice ${n.method}`, notice)
      return this.suspended ? [] : reconnectEvents(this.ctx.sessionId, n)
    }
    return this.route(n)
  }

  public acceptLateCompletion(item: ThreadItem): AgentEvent[] {
    return lateCompletionEvents(this.ctx.sessionId, item, this.ctx.cwd)
  }

  public suspendContent(): void {
    this.suspended = true
  }

  public openCards(): string[] {
    return this.cards.openCards()
  }

  public unsettledCards(): string[] {
    return this.cards.unsettledCards()
  }

  public keepPartial(save: ((itemId: string, text: string) => void) | undefined): void {
    const partial = this.streamingPartial()
    if (!save || !partial?.text.trim()) return
    save(partial.itemId, partial.text)
    this.streaming = undefined
  }

  public streamingPartial(): { itemId: string; text: string } | undefined {
    const answer = this.streaming
    const text = answer ? (this.streamed.get(answer.itemId) ?? '') : ''
    return answer && text ? { itemId: partialKey(answer.codexTurnId, answer.itemId), text } : undefined
  }

  public replySoFar(): AgentEvent[] {
    const itemId = this.streaming?.itemId ?? ''
    const text = this.streamed.get(itemId)
    return text ? [{ type: 'assistant.partial', sessionId: this.ctx.sessionId, turnId: this.ctx.turnId, text, itemId }] : []
  }

  private route(n: ServerNotification): AgentEvent[] {
    switch (n.method) {
      case 'item/agentMessage/delta':
        return this.onAnswerDelta(n.params.itemId, n.params.delta)
      case 'item/reasoning/summaryPartAdded':
        return n.params.summaryIndex > 0 ? this.thinkingDelta(n.params.itemId, '\n\n') : []
      case 'item/reasoning/summaryTextDelta':
        return this.thinkingDelta(n.params.itemId, n.params.delta)
      case 'item/started':
        return this.onStarted(n.params.item, n.params.turnId, n.params.startedAtMs)
      case 'item/completed':
        return this.onCompleted(n.params.item, n.params.turnId)
      case 'item/fileChange/patchUpdated':
        return this.startCards({ type: 'fileChange', id: n.params.itemId, changes: n.params.changes, status: 'inProgress' })
      case 'turn/plan/updated':
        return this.suspended ? [] : this.planned(planSteps(n.params.plan), n.params)
      default:
        return this.routeM3(n)
    }
  }

  private routeM3(n: ServerNotification): AgentEvent[] {
    switch (n.method) {
      case 'item/commandExecution/outputDelta':
        return this.suspended || !this.cards.isOpen(n.params.itemId) ? [] : (this.ctx.outputs?.delta(n.params.itemId, n.params.delta) ?? [])
      case 'thread/tokenUsage/updated':
        if (this.ctx.initiator) this.fills.push(n.params.tokenUsage.last.totalTokens)
        return this.usage(n.params.tokenUsage)
      case 'model/rerouted':
        return this.ctx.usage?.rerouted(n.params) ?? []
      default:
        return []
    }
  }

  private usage(tokenUsage: ThreadTokenUsage): AgentEvent[] {
    const shown = this.reasoningShown
    this.reasoningShown = undefined
    const events = this.ctx.usage?.update(tokenUsage, shown !== undefined) ?? []
    return events.map((e) => (e.type === 'thinking.tokens' && shown !== undefined ? { ...e, itemId: shown } : e))
  }

  private planned(steps: PlanStep[], at: { threadId: string; turnId: string }): AgentEvent[] {
    this.ctx.usage?.planned?.(steps, this.lastStarted, at)
    return [{ type: 'plan.updated', sessionId: this.ctx.sessionId, steps }]
  }

  private onStarted(item: ThreadItem, codexTurnId: string, startedAtMs: number): AgentEvent[] {
    this.lastStarted = item.id
    switch (item.type) {
      case 'agentMessage':
        if (isAsyncQuestion(item)) return this.asked(item)
        this.streaming = { itemId: item.id, codexTurnId }
        return []
      case 'contextCompaction':
        return [this.compactionStarted()]
      case 'webSearch':
        return []
      case 'userMessage':
        if (isOwnReply(item)) this.ctx.ownMessage?.()
        return this.steerFolded(item.clientId, item.id)
      case 'reasoning':
        return this.startThinking(item.id)
      default:
        return this.startTool(item, startedAtMs)
    }
  }

  private startTool(item: ThreadItem, startedAtMs: number): AgentEvent[] {
    const cards = this.startCards(item)
    if (item.type !== 'commandExecution' || !cards.length) return cards
    return [...cards, ...(this.ctx.outputs?.clock(item.id, startedAtMs) ?? [])]
  }

  private steerFolded(clientId: string | null, promptId: string): AgentEvent[] {
    const clientMsgId = this.ctx.fold?.(clientId)
    if (clientMsgId === undefined || this.suspended) return []
    this.lastFold = promptId
    return [{ type: 'steer.folded', sessionId: this.ctx.sessionId, clientMsgId, promptId }]
  }

  private onCompleted(item: ThreadItem, codexTurnId: string): AgentEvent[] {
    switch (item.type) {
      case 'agentMessage':
        return isAsyncQuestion(item) ? this.asked(item) : this.finishAnswer(item.id, item.text)
      case 'reasoning':
        return this.finishThinking(item.id, item.summary.join('\n\n'))
      case 'contextCompaction':
        this.wasCompacted = true
        return [this.compactionEnded(codexTurnId)]
      case 'webSearch':
        return [...this.startCards(item, 'done'), ...this.modelAsked()]
      default: {
        const done = this.completeCards(item)
        return [...this.startCards(item), ...done, ...(done.length ? this.modelAsked() : [])]
      }
    }
  }

  private modelAsked(): AgentEvent[] {
    return this.suspended ? [] : [{ type: 'api.requesting', sessionId: this.ctx.sessionId }]
  }

  private onAnswerDelta(itemId: string, delta: string): AgentEvent[] {
    if (this.suspended || !delta) return []
    const prior = this.streamed.get(itemId) ?? ''
    this.streamed.set(itemId, prior + delta)
    return [this.assistantDelta(itemId, delta, prior.length)]
  }

  private finishAnswer(itemId: string, text: string): AgentEvent[] {
    const streamed = this.streamed.get(itemId) ?? ''
    if (this.streaming?.itemId === itemId) this.streaming = undefined
    this.streamed.delete(itemId)
    if (this.suspended || text.length <= streamed.length || !text.startsWith(streamed)) return []
    return [this.assistantDelta(itemId, text.slice(streamed.length), streamed.length)]
  }

  private asked(item: AgentMessage): AgentEvent[] {
    if (this.suspended || !this.cards.fresh([item], 'done').length) return []
    return [asyncQuestionEvent(this.ctx.sessionId, item)]
  }

  private assistantDelta(itemId: string, text: string, offset: number): AgentEvent {
    return { type: 'assistant.delta', sessionId: this.ctx.sessionId, turnId: this.ctx.turnId, text, itemId, offset }
  }

  private thinkingDelta(itemId: string, text: string): AgentEvent[] {
    if (this.suspended || !text) return []
    return [{ type: 'thinking.delta', sessionId: this.ctx.sessionId, turnId: this.ctx.turnId, text, itemId }]
  }

  private startThinking(itemId: string): AgentEvent[] {
    if (this.suspended) return []
    return [{ type: 'thinking.delta', sessionId: this.ctx.sessionId, turnId: this.ctx.turnId, text: '', itemId }]
  }

  private finishThinking(itemId: string, text: string): AgentEvent[] {
    if (this.suspended) return []
    if (text) this.reasoningShown = itemId
    return [{ type: 'thinking', sessionId: this.ctx.sessionId, turnId: this.ctx.turnId, text, itemId }]
  }

  private startCards(item: ThreadItem, status: 'running' | 'done' = 'running'): AgentEvent[] {
    if (this.suspended) return []
    const fresh = this.cards.fresh(cardsFor(item, this.ctx.cwd), status)
    return fresh.map((card) => ({ type: 'action.started', sessionId: this.ctx.sessionId, action: { ...card, status } }))
  }

  private completeCards(item: ThreadItem): AgentEvent[] {
    return completionsFor(item, this.ctx.cwd).flatMap((completion) => {
      this.cards.completed(completion)
      this.ctx.outputs?.settled(completion.actionId)
      return completionEvents(this.ctx.sessionId, completion)
    })
  }

  private get initiator(): 'manual' | 'auto-window' {
    return this.ctx.initiator ?? 'auto-window'
  }

  private compactionStarted(): AgentEvent {
    return { type: 'compaction.started', sessionId: this.ctx.sessionId, initiator: this.initiator }
  }

  private compactionEnded(codexTurnId: string): AgentEvent {
    const [preTokens, ...after] = this.fills
    const postTokens = after.at(-1)
    const fill = preTokens === undefined || postTokens === undefined ? {} : { preTokens, postTokens }
    return {
      type: 'compaction.ended',
      sessionId: this.ctx.sessionId,
      result: 'success',
      initiator: this.initiator,
      ...fill,
      ...(this.ctx.initiator ? { checkpointUuid: codexTurnId } : {})
    }
  }
}
