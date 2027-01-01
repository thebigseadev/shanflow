// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { tryRecords } from '../platform/try-records'
import type { AsideUsage, SessionRecords, SideChatSpend, SideChatSpendLog } from '../ports'

const isSpend = (v: unknown): v is SideChatSpend => {
  const s = v as Partial<SideChatSpend> | null
  return typeof s?.at === 'number' && typeof s.sessionId === 'string' && typeof s.inputTotal === 'number' && typeof s.output === 'number'
}

export class SideChatSpendStore implements SideChatSpendLog {
  public constructor(
    private readonly records: SessionRecords,
    private readonly now: () => number = Date.now
  ) {}

  public record(sessionId: string, usage: AsideUsage): void {
    const spend: SideChatSpend = { at: this.now(), sessionId, ...usage }
    tryRecords(this.records, 'side-chat-spend', (records) => records.append('side-chat-spend', sessionId, spend))
  }

  public async spends(): Promise<SideChatSpend[]> {
    const kept = tryRecords(this.records, 'side-chat-spend', (records) => records.all('side-chat-spend'), [])
    return kept.map(({ record }) => record).filter(isSpend)
  }
}
