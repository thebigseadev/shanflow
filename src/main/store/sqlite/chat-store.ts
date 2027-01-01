// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChatStore, MessageEntry, MessageRecord, PairFilter, ParsedMessage, SentMessage } from '../../ports'
import { logger } from '../../platform/logger'
import type { Database } from './database'
import { decoded, insertSql, messagePair, messageRow, type Columns, type MessagePair } from './rows'

const log = logger('chat-store')

const OF_PAIR = 'WHERE a = ? AND b = ?'

const toParsed = ({ from, fromTitle, at, text, title }: MessageRecord): ParsedMessage => ({
  from,
  fromTitle,
  at,
  text,
  ...(title ? { title } : {})
})

export class SqliteChatStore implements ChatStore {
  public constructor(private readonly db: Database) {}

  public appendMessage(fromId: string, toId: string, { fromTitle, text, title, auto }: MessageEntry): void {
    this.putAtFreeTime(messagePair(fromId, toId), Date.now(), (sentAt) => ({
      from: fromId,
      fromTitle,
      to: toId,
      at: new Date(sentAt).toISOString(),
      text: text.trim(),
      ...(title ? { title } : {}),
      ...(auto ? { auto } : {})
    }))
  }

  public keepMessage(pair: MessagePair, sentAt: number, message: MessageRecord): void {
    this.putAtFreeTime(pair, sentAt, () => message)
  }

  public readMessages(a: string, b: string): ParsedMessage[] {
    return this.messagesOf(messagePair(a, b)).map(toParsed)
  }

  public messagesOf([a, b]: MessagePair): MessageRecord[] {
    return this.readable(this.db.all(`SELECT data FROM messages ${OF_PAIR} ORDER BY sent_at`, a, b))
  }

  public readLatestMessage(a: string, b: string): ParsedMessage | null {
    const newest = this.db.all<{ data: string }>(`SELECT data FROM messages ${OF_PAIR} ORDER BY sent_at DESC LIMIT 1`, ...messagePair(a, b))
    const [latest] = this.readable(newest)
    return latest ? toParsed(latest) : (this.readMessages(a, b).at(-1) ?? null)
  }

  public async eachSentSince(since: number, between: PairFilter, visit: (message: SentMessage) => void): Promise<void> {
    const sent = `SELECT data FROM messages ${OF_PAIR} AND sent_at >= ? AND auto = 0 ORDER BY sent_at`
    for (const { a, b } of this.db.all<{ a: string; b: string }>('SELECT DISTINCT a, b FROM messages')) {
      if (between(a, b)) this.readable(this.db.all(sent, a, b, since)).forEach(visit)
    }
  }

  public listPeers(sessionId: string): string[] {
    const sql = 'SELECT b AS peer FROM messages WHERE a = ? UNION SELECT a FROM messages WHERE b = ? ORDER BY peer'
    const peers = this.db.all<{ peer: string }>(sql, sessionId, sessionId).map(({ peer }) => peer)
    return peers.filter((peer) => peer !== sessionId)
  }

  public deleteConversations(sessionId: string): void {
    try {
      this.db.run('DELETE FROM messages WHERE a = ? OR b = ?', sessionId, sessionId)
    } catch (error) {
      log.error(`messages of ${sessionId} not deleted`, error)
    }
  }

  private putAtFreeTime(pair: MessagePair, earliest: number, messageAt: (sentAt: number) => MessageRecord): void {
    let sentAt = earliest
    while (!this.put(messageRow(pair, sentAt, messageAt(sentAt)))) sentAt += 1
  }

  private put(row: Columns): boolean {
    return this.db.run(`${insertSql('messages', row)} ON CONFLICT DO NOTHING`, ...Object.values(row)) > 0
  }

  private readable(rows: Array<{ data: string }>): MessageRecord[] {
    return rows.flatMap(({ data }) => decoded<MessageRecord>('messages', data) ?? [])
  }
}
