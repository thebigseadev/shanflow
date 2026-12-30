// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PushPromptParams, SteerControl, SteerStopVerdict } from '../../ports'
import { kindOf } from '../conversation'
import type { PromptLedger } from '../ledger'

export class SteerRefusedError extends Error {
  public constructor(reason: string) {
    super(`Antigravity did not take the steer: ${reason}`)
    this.name = 'SteerRefusedError'
  }
}

export interface SteerHost {
  readonly turnId: string
  readonly ledger: PromptLedger
  readonly started: Promise<boolean>
  userStep(text: string): void
  send(p: PushPromptParams): void
}

export class AcpSteering implements SteerControl {
  private closed = false

  public constructor(private readonly host: SteerHost) {}

  public close(): void {
    this.closed = true
  }

  public async push(p: PushPromptParams): Promise<void> {
    if (this.closed) throw new SteerRefusedError('the turn is ending')
    if (kindOf(p.prompt) === 'add-dir') throw new SteerRefusedError('/add-dir is answered in a turn of its own')
    if (!(await this.host.started) || this.closed) throw new SteerRefusedError('the turn ended before it started')
    this.host.ledger.mint('steer', this.host.turnId, { clientMsgId: p.clientMsgId, images: p.images })
    this.host.userStep(p.prompt)
    this.host.send(p)
  }

  public recoverOnStop(): Promise<SteerStopVerdict[]> {
    this.closed = true
    return Promise.resolve([])
  }
}
