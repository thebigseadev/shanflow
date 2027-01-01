// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asideSpent, type AsideRecord, type AsideRecordExchange, type AsidesKept } from '@shared/protocol'
import type { AsideRecordStore, SessionRecords } from '../ports'
import { tryRecords } from '../platform/try-records'

const EMPTY: AsidesKept = { records: [], deletedTokens: 0 }

const isRecord = (v: unknown): v is AsideRecord =>
  !!v && typeof v === 'object' && typeof (v as AsideRecord).id === 'string' && Array.isArray((v as AsideRecord).exchanges)

const settled = (x: AsideRecordExchange): AsideRecordExchange =>
  x.answer === undefined && !x.stopped && !x.failed ? { ...x, failed: true } : x

export class AsideRecordsStore implements AsideRecordStore {
  public constructor(private readonly records: SessionRecords) {}

  public list(sessionId: string): AsidesKept {
    const kept = tryRecords(this.records, 'side-chats', () => this.read(sessionId), EMPTY)
    return { ...kept, records: kept.records.map((r) => ({ ...r, exchanges: r.exchanges.map(settled) })) }
  }

  public save(sessionId: string, record: AsideRecord): void {
    this.change(sessionId, (kept) => ({ ...kept, records: [...kept.records.filter((r) => r.id !== record.id), record] }))
  }

  public remove(sessionId: string, asideId: string): void {
    this.change(sessionId, (kept) => {
      const gone = kept.records.find((r) => r.id === asideId)
      if (!gone) return kept
      return { records: kept.records.filter((r) => r !== gone), deletedTokens: kept.deletedTokens + asideSpent(gone) }
    })
  }

  public delete(sessionId: string): void {
    tryRecords(this.records, 'side-chats', (records) => records.delete('side-chats', sessionId))
  }

  private change(sessionId: string, next: (kept: AsidesKept) => AsidesKept): void {
    tryRecords(this.records, 'side-chats', (records) => {
      const kept = this.read(sessionId)
      const changed = next(kept)
      if (changed !== kept) records.replace('side-chats', sessionId, changed)
    })
  }

  private read(sessionId: string): AsidesKept {
    const kept = this.records.list('side-chats', sessionId).records.at(-1) as Partial<AsidesKept> | undefined
    if (!kept) return EMPTY
    const records = Array.isArray(kept.records) ? kept.records.filter(isRecord) : []
    return { records, deletedTokens: typeof kept.deletedTokens === 'number' ? kept.deletedTokens : 0 }
  }
}
