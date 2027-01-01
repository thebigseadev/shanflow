// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface MessageRecord {
  from: string
  fromTitle: string
  to: string
  at: string
  text: string
  title?: string
  auto?: true
}

export type ParsedMessage = Omit<MessageRecord, 'to' | 'auto'>
export type MessageEntry = Pick<MessageRecord, 'fromTitle' | 'text' | 'title' | 'auto'>
export type SentMessage = Omit<MessageRecord, 'auto'>
export type PairFilter = (a: string, b: string) => boolean

export interface ChatStore {
  appendMessage(fromId: string, toId: string, entry: MessageEntry): void
  readMessages(a: string, b: string): ParsedMessage[]
  listPeers(sessionId: string): string[]
  readLatestMessage?(a: string, b: string): ParsedMessage | null
  eachSentSince(since: number, between: PairFilter, visit: (message: SentMessage) => void): Promise<void>
  deleteConversations(sessionId: string): void
}
