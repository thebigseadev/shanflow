// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type {
  AgentEvent,
  BoardReviewNote,
  InboundDelivery,
  OptionOverrides,
  PageNotesPart,
  PromptFile,
  PromptImage,
  SendMention,
  UserNest
} from '@shared/protocol'
import { startFailedNote } from '@shared/nesting'
import type { AgentRun, Ports, SteerControl } from '../../ports'
import { liveSteering } from '../turn/live-steering'
import type { SteerPush } from '../turn/turn-dispatch'
import type { RecoveredSteer } from '../turn/turn-events'
import type { OwnQueued, QueuedMessage, UnifiedQueue } from './message-queue'
import { ownInjected } from './queue-view'
import type { UnavailableCheck } from './engine-unavailable'
import { boardReviewImages } from './board-review-delivery'
import { SteerOrigins } from './steer-origins'
import type { PeerLoopGuard } from './peer-loop-guard'
import { FAMILY_REPLY_HINT, buildBoardReviewPrompt, buildInjectPrompt, buildReportPrompt } from '../../transcript'
import { logger } from '../../platform/logger'

const dlog = logger('message-delivery')

export type InjectedMessage = Pick<
  QueuedMessage,
  'from' | 'fromId' | 'sendId' | 'text' | 'title' | 'needsResponse' | 'hopsSinceUser' | 'report' | 'board'
>

interface PromptContext {
  fromParent: boolean
  loopHint: string | undefined
  delivery: InboundDelivery | undefined
}

function injectPrompt(m: InjectedMessage, { fromParent, loopHint, delivery }: PromptContext): string {
  if (m.report) return [buildReportPrompt(m.report), loopHint].filter((h) => !!h).join('\n\n')
  if (m.board) return [buildBoardReviewPrompt(m.text, m.board), loopHint].filter((h) => !!h).join('\n\n')
  const hints = [fromParent ? FAMILY_REPLY_HINT : undefined, loopHint].filter((h) => !!h)
  return buildInjectPrompt({ ...m.from, id: m.fromId }, m.text, {
    title: m.title,
    needsResponse: m.needsResponse,
    delivery,
    hint: hints.length ? hints.join('\n\n') : undefined
  })
}

function injectedMeta(
  m: InjectedMessage,
  delivery: InboundDelivery | undefined,
  images?: PromptImage[]
): { title?: string; needsResponse?: boolean; nest?: UserNest; delivery?: InboundDelivery; board?: BoardReviewNote; images?: PromptImage[] } {
  if (m.board) return { board: m.board, ...(images ? { images } : {}) }
  return {
    ...(m.title ? { title: m.title } : {}),
    ...(m.needsResponse !== undefined ? { needsResponse: m.needsResponse } : {}),
    ...(m.report ? { nest: { kind: 'report' as const, rows: m.report } } : delivery ? { delivery } : {})
  }
}

const cameFromQueue = (m: Pick<QueuedMessage, 'held'>): InboundDelivery | undefined => (m.held ? undefined : 'queued')

export interface Carried {
  as: 'steered' | 'queued' | 'started' | 'lost'
  why?: string | undefined
}

export interface DeliverOwnPromptParams {
  attachments?:
    | { images?: PromptImage[] | undefined; files?: PromptFile[] | undefined; pageNotes?: PageNotesPart | undefined }
    | undefined
  mention?: SendMention | undefined
  clientMsgId: string
  steer: boolean
  now: boolean
}

export interface DeliveryHost {
  isMidTurn(sessionId: string): boolean
  isStopped(sessionId: string): boolean
  liveRun(sessionId: string): AgentRun | undefined
  runTurn(sessionId: string, prompt: string, perCall: OptionOverrides, images?: PromptImage[]): void
  deliverOwnPrompt(sessionId: string, text: string, params: DeliverOwnPromptParams): Promise<unknown>
  pushSteer(steering: SteerControl, steer: SteerPush): Promise<void>
  mirrorPrompt(sessionId: string, text: string, ids: string[]): void
  unavailable: UnavailableCheck
}

type MessageDeliveryPorts = Pick<Ports, 'sessionStore' | 'boards'>

export interface MessageDeliveryDeps {
  emit: (event: AgentEvent) => void
  ports: MessageDeliveryPorts
  host: DeliveryHost
  queue: UnifiedQueue
  loop: PeerLoopGuard
}

export class MessageDelivery {
  private readonly emit: (event: AgentEvent) => void
  private readonly ports: MessageDeliveryPorts
  private readonly host: DeliveryHost
  private readonly queue: UnifiedQueue
  private readonly loop: PeerLoopGuard
  private readonly origins = new SteerOrigins()

  public constructor(deps: MessageDeliveryDeps) {
    this.emit = deps.emit
    this.ports = deps.ports
    this.host = deps.host
    this.queue = deps.queue
    this.loop = deps.loop
  }

  public wake(targetId: string, message: InjectedMessage, unavailable?: string): Carried {
    const msg = this.queue.stamp(message)
    const restore = (): void => this.queue.restoreInbound(targetId, msg)
    if (unavailable) return this.park(targetId, unavailable, restore)
    const clientMsgId = randomUUID()
    const images = boardReviewImages(this.ports, msg)
    this.emit({ type: 'message.injected', sessionId: targetId, from: msg.from, body: msg.text, ...injectedMeta(msg, undefined, images), clientMsgId })
    try {
      return this.startTurn(targetId, msg, this.promptFor(targetId, msg, undefined), images)
    } catch (err) {
      return this.takeBack(targetId, clientMsgId, err, restore)
    }
  }

  private startTurn(sessionId: string, msg: InjectedMessage, prompt: string, images: PromptImage[] | undefined): Carried {
    this.loop.onPeerDelivered(sessionId, msg.hopsSinceUser, false, msg.fromId)
    this.host.runTurn(sessionId, prompt, {}, images)
    this.host.mirrorPrompt(sessionId, prompt, [msg.sendId])
    return { as: 'started' }
  }

  public show(targetId: string, message: InjectedMessage): void {
    this.emit({ type: 'message.injected', sessionId: targetId, from: message.from, body: message.text, ...injectedMeta(message, undefined) })
  }

  public flush(sessionId: string): void {
    if (this.host.isMidTurn(sessionId)) return
    if (this.host.isStopped(sessionId)) return
    if (!this.ports.sessionStore.getSession(sessionId)) return
    this.queue.flushHead(sessionId, (picked) => {
      if (picked.kind === 'own') this.deliverOwn(sessionId, picked.item)
      else void this.carry(sessionId, picked.item, cameFromQueue(picked.item))
    })
  }

  public deliverOwn(sessionId: string, own: OwnQueued, now = false): void {
    const willSteer = !!liveSteering(this.host, sessionId)
    this.emit(ownInjected(sessionId, own, willSteer))
    if (willSteer) this.origins.record(sessionId, own.clientMsgId, { kind: 'own', item: own })
    const params = {
      attachments: { images: own.images, files: own.files, pageNotes: own.pageNotes },
      mention: own.mention,
      clientMsgId: own.clientMsgId,
      steer: willSteer,
      now
    }
    void this.host.deliverOwnPrompt(sessionId, own.text, params).catch((err: unknown) =>
      this.takeBack(sessionId, own.clientMsgId, err, () => this.queue.restoreOwn(sessionId, own))
    )
  }

  private takeBack(sessionId: string, clientMsgId: string, err: unknown, restore: () => void): Carried {
    const message = err instanceof Error ? err.message : String(err)
    dlog.warn(`[${sessionId.slice(0, 8)}] message delivery failed`, message)
    const engineHasIt = !!this.host.liveRun(sessionId)
    if (engineHasIt) return { as: 'started' }
    return this.park(sessionId, startFailedNote(message), restore, clientMsgId)
  }

  private park(sessionId: string, why: string, restore: () => void, shownAs?: string): Carried {
    if (!this.ports.sessionStore.getSession(sessionId)) return { as: 'lost' }
    if (shownAs) this.emit({ type: 'steer.returned', sessionId, clientMsgId: shownAs })
    this.queue.setPaused(sessionId, true)
    restore()
    return { as: 'queued', why }
  }

  public async deliver(sessionId: string, sendId: string): Promise<void> {
    const refuses = this.host.isStopped(sessionId) || !!this.host.liveRun(sessionId)
    if (this.host.isMidTurn(sessionId) && !liveSteering(this.host, sessionId) && refuses) return
    const msg = this.queue.takeInbound(sessionId, sendId)
    if (msg) await this.carry(sessionId, msg, cameFromQueue(msg))
  }

  public steerIn(sessionId: string, msg: Omit<QueuedMessage, 'seq'>): Promise<Carried> {
    return this.carry(sessionId, this.queue.stamp(msg), undefined)
  }

  private async carry(sessionId: string, msg: QueuedMessage, ownTurnWord: InboundDelivery | undefined): Promise<Carried> {
    const clientMsgId = randomUUID()
    const restore = (): void => this.queue.restoreInbound(sessionId, msg)
    const steering = liveSteering(this.host, sessionId)
    const delivery = steering ? 'steered' : ownTurnWord
    const images = boardReviewImages(this.ports, msg)
    this.emit({
      type: 'message.injected',
      sessionId,
      from: msg.from,
      body: msg.text,
      ...injectedMeta(msg, delivery, images),
      ...(steering ? { steer: true } : {}),
      clientMsgId
    })
    const prompt = this.promptFor(sessionId, msg, delivery)
    if (steering) {
      this.loop.onPeerDelivered(sessionId, msg.hopsSinceUser, true, msg.fromId)
      this.origins.record(sessionId, clientMsgId, { kind: 'inbound', msg })
      try {
        await this.host.pushSteer(steering, { sessionId, prompt, images, clientMsgId })
        this.host.mirrorPrompt(sessionId, prompt, [msg.sendId, clientMsgId])
        return { as: 'steered' }
      } catch (e) {
        dlog.warn(`[${sessionId.slice(0, 8)}] steer delivery failed`, e instanceof Error ? e.message : e)
        if (!this.origins.take(sessionId, clientMsgId)) return { as: 'queued' }
        const unavailable = await this.host.unavailable(sessionId)
        if (this.host.liveRun(sessionId)) {
          restore()
          this.emit({ type: 'steer.returned', sessionId, clientMsgId })
          return { as: 'queued' }
        }
        if (unavailable) return this.park(sessionId, unavailable, restore, clientMsgId)
      }
    }
    try {
      return this.startTurn(sessionId, msg, steering ? this.promptFor(sessionId, msg, ownTurnWord) : prompt, images)
    } catch (err) {
      return this.takeBack(sessionId, clientMsgId, err, restore)
    }
  }

  public steerSent(sessionId: string, steer: RecoveredSteer): void {
    this.origins.recordFresh(sessionId, steer)
  }

  public steerFolded(sessionId: string, clientMsgId: string): void {
    this.origins.dropFresh(sessionId, clientMsgId)
  }

  public parkRecovered(sessionId: string, steer: RecoveredSteer): void {
    const origin = this.origins.take(sessionId, steer.clientMsgId)
    if (origin?.kind === 'inbound') return this.queue.restoreInbound(sessionId, origin.msg)
    if (origin?.kind === 'own') return this.queue.restoreOwn(sessionId, origin.item)
    const { clientMsgId, text, images, files, pageNotes, mention, fromPhone } = origin?.steer ?? steer
    this.queue.enqueueOwn(sessionId, {
      clientMsgId,
      text,
      ...(images?.length ? { images } : {}),
      ...(files?.length ? { files } : {}),
      ...(pageNotes ? { pageNotes } : {}),
      ...(mention ? { mention } : {}),
      ...(fromPhone ? { fromPhone } : {})
    })
  }

  public requeueTakenBack(sessionId: string, clientMsgId: string): void {
    const origin = this.origins.take(sessionId, clientMsgId)
    if (origin?.kind === 'inbound') this.queue.restoreInbound(sessionId, origin.msg)
  }

  public dropSession(sessionId: string): void {
    this.origins.drop(sessionId)
  }

  private promptFor(targetId: string, m: InjectedMessage, delivery: InboundDelivery | undefined): string {
    const parentId = this.ports.sessionStore.getSession(targetId)?.parentId
    return injectPrompt(m, { fromParent: !!parentId && parentId === m.fromId, loopHint: this.loop.hint(m.hopsSinceUser), delivery })
  }
}
