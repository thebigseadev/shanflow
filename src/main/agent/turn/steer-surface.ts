// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { PermissionMode, SteerRetractOutcome } from '@shared/protocol'
import type { InputQueue } from '../../input-queue'
import { buildUserMessage } from '../messages'
import type { PushPromptParams, StartTurnParams, SteerControl, SteerStopVerdict, SteerWithdraw } from '../types'
import { steerCanceller } from './steer-cancel'
import type { CancelSteer, LiveSteer } from './steer-registry'
import type { GenerationTracker } from './generations'
import type { LiveSettings } from './live-settings'
import type { MessageRouter } from './route'
import type { NotePause } from './note-pause'
import type { SendNow } from './send-now'

export interface SteerDeps {
  sessionId: string
  emit: StartTurnParams['emit']
  status: StartTurnParams['status']
  handle: () => Query | undefined
  input: InputQueue<SDKUserMessage>
  generations: GenerationTracker
  router: Pick<MessageRouter, 'resume'>
  settings: LiveSettings
  sendNow: SendNow
  notePause: NotePause
  agentSessionId: () => string
}

export class SteerSurface {
  public constructor(private readonly deps: SteerDeps) {}

  public control(): SteerControl {
    return new SdkSteering(this)
  }

  public withdrawal(): SteerWithdraw | undefined {
    const handle = this.deps.handle()
    if (handle && !steerCanceller(handle)) return undefined
    const cancel: CancelSteer = (uuid) => steerCanceller(this.deps.handle())?.(uuid) ?? Promise.resolve(false)
    return { retract: (id) => this.retractSteer(id, cancel), sendNow: () => this.sendNow(cancel) }
  }

  public async pushPrompt(p: PushPromptParams): Promise<void> {
    const uuid = randomUUID()
    const built = buildUserMessage(p.prompt, p.images, this.deps.agentSessionId(), uuid)
    const behindStep = !!p.now && this.deps.sendNow.atStep()
    const m: SDKUserMessage = p.now && !behindStep ? sentNow(built) : built
    const tid = this.deps.generations.enqueueSteer(uuid, m, p)
    this.deps.emit({ type: 'turn.started', sessionId: this.deps.sessionId, turnId: tid, ...(p.wake ? { wake: p.wake } : {}) })
    this.deps.status.turnAnnounced('steer')
    const flagged = this.deps.settings.applyFlags(p)
    const live = this.deps.settings.applyLive(p)
    this.deps.notePause.messageSent()
    this.deps.input.enqueue(m)
    if (behindStep) this.deps.sendNow.press()
    await Promise.all([live, flagged])
  }

  public applyLiveMode(mode: PermissionMode): Promise<void> {
    return this.deps.settings.applyLive({ prompt: '', permissionMode: mode })
  }

  public resumeRouter(): void {
    if (this.deps.router.resume()) this.deps.status.turnAnnounced('resume')
  }

  private async retractSteer(clientMsgId: string, cancel: CancelSteer): Promise<SteerRetractOutcome> {
    const g = this.deps.generations
    const popped = this.deps.input.retractLast((m) => g.clientMsgIdOf(m) === clientMsgId)
    if (popped) {
      g.withdrawQueued(popped)
      return 'dropped'
    }
    return (await g.withdrawSent(clientMsgId, cancel)) ? 'dropped' : 'too-late'
  }

  private async sendNow(cancel: CancelSteer): Promise<void> {
    if (this.deps.sendNow.atStep()) return this.deps.sendNow.press()
    const withdrawn: LiveSteer[] = []
    for (const s of this.deps.generations.liveSteers())
      if (await this.deps.generations.withdrawToResend(s.clientMsgId, cancel)) withdrawn.push(s)
    for (const s of withdrawn) this.resendNow(s)
  }

  private resendNow(s: LiveSteer): void {
    const uuid = randomUUID()
    const m = sentNow({ ...s.message, uuid })
    if (this.deps.generations.resend(s.clientMsgId, uuid, m)) this.deps.input.enqueue(m)
  }

  public async recoverAllOnStop(): Promise<SteerStopVerdict[]> {
    const g = this.deps.generations
    const verdicts: SteerStopVerdict[] = []
    while (this.deps.input.isHeld()) {
      const popped = this.deps.input.retractLast((m) => g.clientMsgIdOf(m) !== undefined)
      const p = popped && g.withdrawQueued(popped)
      if (!p?.clientMsgId) break
      verdicts.push({ clientMsgId: p.clientMsgId, text: p.prompt, images: p.images, recovered: true })
    }
    const cancel = steerCanceller(this.deps.handle()) ?? (async () => false)
    const steers = g.liveSteers()
    const recovered = await Promise.all(steers.map((s) => g.withdrawSent(s.clientMsgId, cancel)))
    steers.forEach(({ clientMsgId, text, images }, i) => verdicts.push({ clientMsgId, text, images, recovered: !!recovered[i] }))
    return verdicts
  }
}

const sentNow = (m: SDKUserMessage): SDKUserMessage => ({ ...m, priority: 'now', origin: { kind: 'human' } })

class SdkSteering implements SteerControl {
  public constructor(private readonly surface: SteerSurface) {}

  public push(p: PushPromptParams): Promise<void> {
    return this.surface.pushPrompt(p)
  }

  public recoverOnStop(): Promise<SteerStopVerdict[]> {
    return this.surface.recoverAllOnStop()
  }

  public get withdraw(): SteerWithdraw | undefined {
    return this.surface.withdrawal()
  }
}
