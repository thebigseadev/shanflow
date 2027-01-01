// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import type { SessionRecords } from '../../ports'
import type { AcpStep } from './acp-step'

const log = logger('antigravity/acp-record')

export interface AcpMeta {
  k: 'meta'
  acpSessionId: string
  cwd: string
  dirs: string[]
  pendingCarry?: string | undefined
  renewed?: true | undefined
  nextIndex: number
  modeId?: string | undefined
}

export interface AcpConversation {
  steps: AcpStep[]
  meta: AcpMeta | undefined
  nextIndex: number
}

export class AcpRecordStore {
  public constructor(
    private readonly records: SessionRecords,
    private readonly onSession?: ((acpSessionId: string) => void) | undefined
  ) {}

  public step(cid: string, step: AcpStep): void {
    this.duringTurn(cid, () => this.records.append('agy-step', cid, step))
  }

  public meta(cid: string, meta: Omit<AcpMeta, 'k'>): void {
    this.duringTurn(cid, () => this.records.replace('agy-meta', cid, { k: 'meta', ...meta }))
    if (meta.acpSessionId) this.onSession?.(meta.acpSessionId)
  }

  public seed(cid: string, steps: readonly AcpStep[], meta: Omit<AcpMeta, 'k'>): void {
    this.together(() => {
      for (const step of steps) this.records.append('agy-step', cid, step)
      this.records.replace('agy-meta', cid, { k: 'meta', ...meta })
    })
  }

  public has(cid: string): boolean {
    return this.records.has('agy-step', cid) || this.records.has('agy-meta', cid)
  }

  public agyIdOf(cid: string): string | undefined {
    return this.metaOf(cid)?.acpSessionId
  }

  public load(cid: string): AcpConversation {
    const written = this.records.list('agy-step', cid).records as AcpStep[]
    const lastOfEach = new Map(written.map((step) => [step.id, step]))
    const steps = [...lastOfEach.values()].sort((a, b) => a.index - b.index)
    const meta = this.metaOf(cid)
    return { steps, meta, nextIndex: Math.max(meta?.nextIndex ?? 0, (steps.at(-1)?.index ?? -1) + 1) }
  }

  public delete(cid: string): void {
    this.records.delete('agy-step', cid)
    this.records.delete('agy-meta', cid)
  }

  public together<T>(fn: () => T): T {
    return this.records.together(fn)
  }

  private metaOf(cid: string): AcpMeta | undefined {
    return this.records.list('agy-meta', cid).records.at(-1) as AcpMeta | undefined
  }

  private duringTurn(cid: string, write: () => void): void {
    try {
      write()
    } catch (err) {
      log.warn(`record of ${cid} not written: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
