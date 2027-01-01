// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type RecordKind =
  | 'thinking-text'
  | 'rewind'
  | 'plan-decision'
  | 'partial'
  | 'answer'
  | 'codex-turn'
  | 'nest'
  | 'side-chats'
  | 'side-chat-spend'
  | 'agy-step'
  | 'agy-meta'
  | 'agy-turn'
  | 'agy-prompts'

export interface RecordList {
  last: number
  records: unknown[]
}

export interface KeyedRecord {
  key: string
  record: unknown
}

export interface SessionRecords {
  append(kind: RecordKind, key: string, record: unknown): void
  replace(kind: RecordKind, key: string, record: unknown): void
  list(kind: RecordKind, key: string, after?: number): RecordList
  all(kind: RecordKind): KeyedRecord[]
  has(kind: RecordKind, key: string): boolean
  copy(kind: RecordKind, from: string, to: string): void
  delete(kind: RecordKind, key: string): void
  together<T>(fn: () => T): T
}
