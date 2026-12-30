// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { AuthReason, WakeTask } from '@shared/protocol'
import type { PushPromptParams, StartTurnParams, SteerStopVerdict, TurnEnd, UnsendCandidate } from '../types'
import { SteerRegistry, type CancelSteer, type FoldedSteer, type LiveSteer } from './steer-registry'
import type { FinishedWork } from './turn-work-meter'
import { begun, continues, generation, type Generation } from './generation-record'

export interface GenerationDeps {
  emit: StartTurnParams['emit']
  status: Pick<StartTurnParams['status'], 'turnAnnounced'>
  sessionId: string
  onTurnComplete: StartTurnParams['onTurnComplete']
  logTiming: (end: GenerationEnd) => void
  drainInput: () => SDKUserMessage[]
  holdsNotice?: (taskId: string) => boolean
}

export type GenerationEnd = 'normal' | 'stopped' | 'undelivered' | 'failed' | 'planLimit'

export class GenerationTracker {
  public readonly seedTurnId = randomUUID()
  private readonly pending: Generation[]
  private readonly steers = new SteerRegistry()
  private readonly wakes: WakeTask[] = []
  private endedCompacted = false
  private carry: PushPromptParams[] | undefined
  private returnedSteers: SteerStopVerdict[] = []

  public constructor(
    private readonly deps: GenerationDeps,
    seed = true
  ) {
    this.pending = seed ? [generation(this.seedTurnId)] : []
  }

  private get head(): Generation | undefined {
    return this.pending[0]
  }

  public headTurnId(): string | undefined {
    return this.head?.tid
  }

  public currentTurnId(): string {
    return this.headTurnId() ?? this.seedTurnId
  }

  public hasPendingTurns(): boolean {
    return this.pending.length > 0
  }

  public headHasStreamed(): boolean {
    return this.head?.streamed ?? false
  }

  public headHasStarted(): boolean {
    return this.head?.started ?? false
  }

  public headStopRequested(): boolean {
    return this.head?.stopRequested ?? false
  }

  public markHeadTaken(): void {
    if (this.head) this.head.taken = true
  }

  public markHeadProduced(): void {
    if (this.head) this.head.produced = true
  }

  public markCompacted(): void {
    if (this.head) this.head.compacted = true
  }

  public setLastAssistantText(text: string): void {
    if (this.head) this.head.lastText = text
  }

  public anchorHead(checkpointUuid: string): void {
    if (this.head) this.head.checkpointUuid = checkpointUuid
  }

  public requestStop(): string | undefined {
    for (const g of this.pending) g.stopRequested = true
    return this.head?.tid
  }

  public claimInterruptAnnounce(): boolean {
    if (this.head?.interruptAnnounced) return false
    if (this.head) this.head.interruptAnnounced = true
    return true
  }

  public get compacted(): boolean {
    return this.head?.compacted ?? false
  }
  public get lastCompacted(): boolean {
    return this.endedCompacted
  }
  public get pendingContinue(): boolean {
    return this.carry !== undefined
  }
  public get pendingCarry(): PushPromptParams[] | undefined {
    return this.carry
  }
  public get lastAssistantText(): string {
    return this.head?.lastText ?? ''
  }

  public hasUnbegun(): boolean {
    return this.pending.some((g) => !begun(g))
  }

  public queuedHeadUuid(): string | undefined {
    const head = this.head
    return head && !begun(head) ? this.steers.queuedUuid(head.tid) : undefined
  }

  public markHeadStreamed(): FoldedSteer | undefined {
    const head = this.head
    if (!head || head.streamed) return undefined
    head.streamed = true
    return this.steers.claimFold(this.steers.steerForTid(head.tid))
  }

  public foldByUuid(uuid: string | undefined): FoldedSteer | undefined {
    const entry = uuid === undefined ? undefined : this.steers.byUuid(uuid)
    if (!entry) return undefined
    const claimed = this.steers.claimFold(entry)
    if (entry.started) return claimed
    entry.started = true
    if (this.head?.tid === entry.tid) this.head.started = true
    else this.dropTid(entry.tid)
    return claimed
  }

  public noteWake(wake: WakeTask): boolean {
    if (this.deps.holdsNotice?.(wake.taskId)) return false
    this.wakes.push(wake)
    return true
  }

  public adoptSelfStartedTurn(messageStart: boolean, live: boolean): boolean {
    const wokeAhead = this.wakes.length > 0 && this.queuedHeadUuid() !== undefined
    if (this.head && !wokeAhead) {
      if (messageStart) this.wakes.length = 0
      return false
    }
    const wake = this.wakes.splice(0)
    if (!live && (this.head || !messageStart)) return false
    const gen = generation(randomUUID())
    this.pending.unshift(gen)
    const { sessionId } = this.deps
    this.deps.emit({ type: 'turn.started', sessionId, turnId: gen.tid, ...(wake.length ? { wake } : {}) })
    this.deps.status.turnAnnounced('self-started')
    return !live
  }

  public dropHeadPendingTurn(): void {
    if (this.head) this.dropTid(this.head.tid)
  }

  public pushTurnId(): string {
    const g = generation(randomUUID())
    this.pending.push(g)
    return g.tid
  }

  public enqueueSteer(uuid: string, message: SDKUserMessage, params: PushPromptParams): string {
    const followsTurn = this.hasPendingTurns()
    const tid = this.pushTurnId()
    this.steers.add({ uuid, message, params, tid, followsTurn })
    return tid
  }

  public returnUnread(): void {
    this.returnedSteers = this.steers.takeUnread()
    const { sessionId } = this.deps
    for (const { clientMsgId } of this.returnedSteers) this.deps.emit({ type: 'steer.returned', sessionId, clientMsgId })
  }

  public clientMsgIdOf(message: SDKUserMessage): string | undefined {
    return this.steers.byMessage(message)?.params.clientMsgId
  }

  public liveSteers(): LiveSteer[] {
    return this.steers.live()
  }

  public withdrawQueued(message: SDKUserMessage): PushPromptParams | undefined {
    const entry = this.steers.byMessage(message)
    if (entry) this.dropTid(entry.tid)
    return entry?.params
  }

  public async withdrawSent(clientMsgId: string, cancel: CancelSteer): Promise<boolean> {
    const entry = this.steers.byClient(clientMsgId)
    if (!entry || entry.state === 'taken') return false
    entry.state = 'taken'
    const withdrawn = await this.steers.withdraw(entry, cancel)
    if (withdrawn) this.dropTid(entry.tid)
    else this.steers.delete(entry)
    return withdrawn
  }

  public async withdrawToResend(clientMsgId: string, cancel: CancelSteer): Promise<boolean> {
    const entry = this.steers.byClient(clientMsgId)
    if (entry?.state !== 'sent') return false
    entry.state = 'withdrawing'
    const withdrawn = await this.steers.withdraw(entry, cancel)
    if (entry.state !== 'withdrawing') return false
    if (!withdrawn) {
      entry.state = 'sent'
      entry.withdrawal = undefined
    }
    return withdrawn
  }

  public resend(clientMsgId: string, uuid: string, message: SDKUserMessage): boolean {
    const entry = this.steers.byClient(clientMsgId)
    if (entry?.state !== 'withdrawing') return false
    this.steers.delete(entry)
    const { params, tid, followsTurn } = entry
    this.steers.add({ uuid, message, params, tid, followsTurn })
    return true
  }

  private dropTid(tid: string): void {
    const i = this.pending.findIndex((g) => g.tid === tid)
    if (i >= 0) this.pending.splice(i, 1)
    this.steers.dropTid(tid)
  }

  public complete(end: GenerationEnd = 'normal', message = '', work?: FinishedWork, authReason?: AuthReason): void {
    const gen = this.pending.shift()
    if (gen) this.steers.dropTid(gen.tid)
    const tid = gen?.tid ?? this.seedTurnId
    if (end === 'normal') return this.completeNormally(tid, gen, work)
    this.emitWork(tid, work)
    this.deps.logTiming(end)
    const unsend = this.unsendCandidate(end, gen)
    const unanswered = (end === 'failed' || end === 'planLimit') && !gen?.streamed
    this.deps.onTurnComplete?.({
      turnId: tid,
      ...turnEnd(end, message),
      ...(authReason ? { authReason } : {}),
      needsContinue: false,
      compacted: false,
      ...(unsend ? { unsend } : {}),
      ...(unanswered ? { unanswered } : {}),
      ...(this.returnedSteers.length ? { returnedSteers: this.returnedSteers } : {})
    })
  }

  private completeNormally(tid: string, gen: Generation | undefined, work: FinishedWork | undefined): void {
    const willContinue = !!gen && continues(gen)
    const checkpointUuid = gen?.checkpointUuid
    this.deps.emit({
      type: 'turn.completed',
      sessionId: this.deps.sessionId,
      turnId: tid,
      willContinue,
      ...(checkpointUuid !== undefined ? { checkpointUuid } : {})
    })
    if (!willContinue) this.emitWork(tid, work)
    this.deps.logTiming('normal')
    this.endedCompacted = gen?.compacted ?? false
    if (willContinue) {
      this.carry = this.deps
        .drainInput()
        .map((m) => this.steers.byMessage(m)?.params)
        .filter((p): p is PushPromptParams => !!p)
      return
    }
    this.deps.onTurnComplete?.({ turnId: tid, end: 'completed', needsContinue: false, compacted: this.endedCompacted })
  }

  private emitWork(turnId: string, work: FinishedWork | undefined): void {
    if (work) this.deps.emit({ type: 'turn.work', sessionId: this.deps.sessionId, turnId, ...work })
  }

  private unsendCandidate(end: GenerationEnd, gen: Generation | undefined): UnsendCandidate | undefined {
    if (end !== 'stopped' && end !== 'undelivered') return undefined
    if (gen?.produced || gen?.compacted || this.hasPendingTurns()) return undefined
    if (end === 'undelivered') return { undelivered: true }
    if (gen?.checkpointUuid) return { checkpointUuid: gen.checkpointUuid }
    const neverRecorded = gen && !gen.taken
    return neverRecorded ? { undelivered: true } : undefined
  }
}

function turnEnd(end: Exclude<GenerationEnd, 'normal'>, message: string): TurnEnd {
  return end === 'failed' || end === 'planLimit' ? { end, message } : { end: 'interrupted' }
}
