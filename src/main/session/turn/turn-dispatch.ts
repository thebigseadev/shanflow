// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type {
  OptionOverrides,
  PageNotesPart,
  PromptFile,
  PromptImage,
  SendCommand,
  SendMention,
  SendReceipt,
  SteerRetractResult
} from '@shared/protocol'
import { buildAttachedFilesMarker } from '@shared/attachments'
import { formatPageNotes } from '@shared/page-notes'
import { redactUrl } from '@shared/redact-url'
import { bareCommand } from '@shared/slash-commands'
import { imageCount } from '../messaging/queue-view'
import { expandSendCommand } from '../messaging/send-command'
import type { Ports, SteerControl, SteerWithdraw } from '../../ports'
import type { TurnConfigResolver } from './turn-config'
import type { RunRegistry } from '../run-registry'
import type { RunStatus } from '../run-status'
import type { PromptMirror } from '../remote-sync/prompt-mirror'
import type { WarmPoolSpawner } from '../warm/warm-pool-spawner'
import type { CompactionWindowResolver } from '../compact/compaction-window'
import type { TurnRunner } from './turn-runner'
import { liveOptions } from './live-options'
import { liveSteering } from './live-steering'
import type { TurnSeams } from './turn-seams'
import type { RecoveredSteer } from './turn-events'
import { composedSteer, returnRefusedSteer } from './steer-recovery'
import { requireSession } from '../session-lookup'
import { runLoopCommand } from '../schedule/loop-command'
import { logger } from '../../platform/logger'
import { countAttachments, engineDims } from '../../analytics/usage-dims'

const dlog = logger('turn-dispatch')

const STARTED: SendReceipt = { kind: 'started' }
const STEERED: SendReceipt = { kind: 'steered' }
const QUEUED: SendReceipt = { kind: 'queued' }

type TurnDispatcherPorts = Pick<Ports, 'sessionStore' | 'staging' | 'usage'>

export interface SendExtras {
  attachments?:
    | { images?: PromptImage[] | undefined; files?: PromptFile[] | undefined; pageNotes?: PageNotesPart | undefined }
    | undefined
  mention?: SendMention | undefined
  clientMsgId?: string | undefined
  delivery?: 'steer' | 'fresh' | 'auto' | 'queue' | undefined
  origin?: 'remote' | undefined
  fromPhone?: true | undefined
  auto?: true | undefined
  keepHeldCards?: true | undefined
  now?: boolean | undefined
}

export interface SteerPush extends Pick<SendExtras, 'clientMsgId' | 'now'> {
  sessionId: string
  prompt: string
  images?: PromptImage[] | undefined
  overrides?: OptionOverrides | undefined
}

interface SteerArgs {
  sessionId: string
  prompt: string
  text: string
  images: PromptImage[] | undefined
  overrides: OptionOverrides
  extras: SendExtras
  composed: RecoveredSteer
  remote: boolean
}

export interface DispatchParts {
  registry: RunRegistry
  spawner: WarmPoolSpawner
  compaction: CompactionWindowResolver
  runner: TurnRunner
  mirror: PromptMirror
  status: Pick<RunStatus, 'isMidTurn'>
}

export class TurnDispatcher {
  private readonly registry: RunRegistry
  private readonly mirror: PromptMirror
  private readonly starting = new Set<string>()

  public constructor(
    private readonly ports: TurnDispatcherPorts,
    private readonly config: TurnConfigResolver,
    private readonly parts: DispatchParts,
    private readonly seams: TurnSeams
  ) {
    this.registry = parts.registry
    this.mirror = parts.mirror
  }

  public async sendPrompt(
    sessionId: string,
    prompt: string,
    overrides: OptionOverrides = {},
    extras: SendExtras = {}
  ): Promise<SendReceipt> {
    const receipt = await this.route(sessionId, prompt, overrides, extras)
    if (extras.clientMsgId && receipt.kind !== 'command')
      this.seams.emit({ type: 'prompt.sent', sessionId, clientMsgId: extras.clientMsgId, text: prompt, receipt: receipt.kind, ...sentImages(extras, receipt.kind) })
    return receipt
  }

  private async route(sessionId: string, prompt: string, overrides: OptionOverrides, extras: SendExtras): Promise<SendReceipt> {
    const loop = this.loopCommand(sessionId, prompt)
    if (loop) return loop
    const command = bareCommand(prompt)
    if (command) return this.command(sessionId, command, overrides, extras)
    if (this.waits(sessionId, extras)) return this.queue(sessionId, prompt, extras)
    return this.deliver(sessionId, prompt, overrides, extras)
  }

  public runCommand(sessionId: string, command: SendCommand): Promise<SendReceipt> {
    return this.command(sessionId, command, {}, {})
  }

  private async command(
    sessionId: string,
    command: SendCommand,
    overrides: OptionOverrides,
    { attachments: _, ...extras }: SendExtras
  ): Promise<SendReceipt> {
    const text = `/${command}`
    const busy = this.parts.status.isMidTurn(sessionId) || this.starting.has(sessionId) || this.waits(sessionId, extras)
    if (busy && extras.delivery !== 'fresh') return this.queue(sessionId, text, extras)
    await this.deliver(sessionId, text, overrides, extras)
    return { kind: 'command', command }
  }

  private waits(sessionId: string, { delivery }: SendExtras): boolean {
    const taken = this.starting.has(sessionId) || (!!this.registry.liveRun(sessionId) && !this.registry.isStopped(sessionId))
    if (delivery === 'steer') return taken && !liveSteering(this.registry, sessionId)
    if (delivery !== 'queue') return false
    const running = this.parts.status.isMidTurn(sessionId) && !this.registry.isStopped(sessionId)
    return running || this.starting.has(sessionId) || this.seams.messaging.isQueuePaused(sessionId)
  }

  private queue(sessionId: string, text: string, { attachments, mention, clientMsgId, fromPhone }: SendExtras): SendReceipt {
    dlog.info(`[${sessionId.slice(0, 8)}] sendPrompt → queued`)
    this.ports.usage?.count('turn.queued', engineDims(this.ports.sessionStore.getSession(sessionId)))
    this.registry.endCarriedHold(sessionId)
    this.seams.messaging.enqueuePrompt(sessionId, {
      clientMsgId: clientMsgId ?? randomUUID(),
      text,
      ...attachments,
      mention,
      fromPhone
    })
    return QUEUED
  }

  private async deliver(
    sessionId: string,
    prompt: string,
    overrides: OptionOverrides,
    extras: SendExtras
  ): Promise<SendReceipt> {
    const { mention, clientMsgId } = extras
    const images = withNoteImages(extras)
    countAttachments(this.ports.usage, extras.attachments)
    const steering = extras.delivery === 'fresh' ? undefined : liveSteering(this.registry, sessionId)
    this.seams.events.publish('userPrompted', sessionId, extras.auto)
    if (!extras.keepHeldCards) this.seams.gates.dropHeldGates(sessionId)
    if (mention?.id) this.registry.setTarget(sessionId, mention.id)
    const attachMarker = buildAttachedFilesMarker(
      (extras.attachments?.files ?? [])
        .map((f) => this.ports.staging.pathFor(sessionId, f.id))
        .filter((p): p is string => p !== null)
    )
    const withAttachments = (text: string): string => withMarker(withNotes(text, extras.attachments?.pageNotes), attachMarker)
    const remote = this.remoteOrigin(sessionId, extras)
    const text = remote ? withAttachments(prompt) : withAttachments(expandSendCommand(prompt))
    const composed = composedSteer(prompt, extras)
    if (steering) return this.steerLive(steering, { sessionId, prompt, text, images, overrides, extras, composed, remote })
    this.starting.add(sessionId)
    let report: string | undefined
    try {
      const reviving = this.parts.spawner.inFlightRevive(sessionId)
      if (reviving) {
        dlog.info(`[${sessionId.slice(0, 8)}] sendPrompt awaiting in-flight revive`)
        await reviving
      }
      while (this.registry.isRunning(sessionId)) await this.registry.released(sessionId)
      report = prompt.trimStart().startsWith('/') ? undefined : this.seams.messaging.heldReport(sessionId)
      const withReport = (t: string): string => (report ? `${t}\n\n${report}` : t)
      const steer = { ...composed, text: withReport(prompt) }
      this.parts.runner.runTurn({ sessionId, prompt: withReport(text), perCall: overrides, images, clientMsgId, now: extras.now, composed: steer })
    } finally {
      this.starting.delete(sessionId)
      if (report && this.registry.isRunning(sessionId)) this.seams.messaging.heldReportCarried(sessionId)
    }
    if (!remote) this.mirror.speak(sessionId, text, [clientMsgId])
    return STARTED
  }

  private loopCommand(sessionId: string, prompt: string): SendReceipt | undefined {
    const { gates, schedules } = this.seams
    return runLoopCommand(sessionId, prompt, {
      core: schedules?.current,
      note: (id, note) => gates.note(id, note),
      sessions: this.ports.sessionStore
    })
  }

  private async steerLive(steering: SteerControl, a: SteerArgs): Promise<SendReceipt> {
    const { sessionId, extras, extras: { clientMsgId }, images, composed } = a
    if (clientMsgId) this.seams.events.publish('steerSent', sessionId, composed)
    try {
      await this.pushSteer(steering, { sessionId, prompt: a.text, images, overrides: a.overrides, clientMsgId, now: extras.now })
    } catch (err) {
      if (extras.keepHeldCards) return this.deliver(sessionId, a.prompt, a.overrides, { ...extras, delivery: 'fresh' })
      returnRefusedSteer(this.seams, sessionId, composed, err)
      return QUEUED
    }
    if (!a.remote) this.mirror.speak(sessionId, a.text, [clientMsgId])
    this.ports.usage?.count('turn.steered', engineDims(this.ports.sessionStore.getSession(sessionId)))
    return STEERED
  }

  public async pushSteer(steering: SteerControl, steer: SteerPush): Promise<void> {
    const { sessionId } = steer
    const session = requireSession(this.ports, sessionId)
    const opts = this.config.effectiveOptions(session, steer.overrides)
    dlog.info(`[${sessionId.slice(0, 8)}] STEER live run, model=${opts.model}`)
    this.registry.advance(sessionId, 'steer')
    await steering.push({
      prompt: steer.prompt,
      images: steer.images,
      ...liveOptions(opts, session),
      autoCompactWindow: this.parts.compaction.liveWindowFor(sessionId),
      clientMsgId: steer.clientMsgId,
      now: steer.now
    })
  }

  public async retractSteer(sessionId: string, clientMsgId: string): Promise<SteerRetractResult> {
    const withdraw = this.withdrawal(sessionId)
    const outcome = typeof withdraw === 'string' ? withdraw : await withdraw.retract(clientMsgId)
    if (outcome === 'dropped') this.seams.events.publish('steerTakenBack', sessionId, clientMsgId)
    return { outcome }
  }

  public async sendSteersNow(sessionId: string): Promise<void> {
    const withdraw = this.withdrawal(sessionId)
    if (typeof withdraw !== 'string') await withdraw.sendNow()
  }

  private withdrawal(sessionId: string): SteerWithdraw | 'too-late' | 'unsupported' {
    const steering = liveSteering(this.registry, sessionId)
    if (!steering) return 'too-late'
    return steering.withdraw ?? 'unsupported'
  }

  private remoteOrigin(sessionId: string, { origin, clientMsgId }: SendExtras): boolean {
    if (origin === 'remote') this.mirror.typedOnPhone(sessionId, clientMsgId)
    return origin === 'remote' || this.mirror.cameFromPhone(sessionId, clientMsgId)
  }
}

function withNotes(text: string, notes: PageNotesPart | undefined): string {
  const block = notes ? formatPageNotes(notes, redactUrl) : ''
  return block && text ? `${text}\n\n${block}` : text || block
}

function withMarker(text: string, marker: string): string {
  return marker ? `${text}\n\n${marker}` : text
}

function withNoteImages(extras: SendExtras): PromptImage[] | undefined {
  const all = [...(extras.attachments?.images ?? []), ...(extras.attachments?.pageNotes?.images ?? [])]
  return all.length ? all : extras.attachments?.images
}

const sentImages = ({ attachments, fromPhone }: SendExtras, receipt: SendReceipt['kind']): { imageCount?: number; images?: PromptImage[] | undefined } =>
  fromPhone && receipt !== 'queued' ? { ...imageCount(attachments), images: attachments?.images } : imageCount(attachments)
