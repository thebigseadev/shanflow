// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRecords } from './platform/kept-session-records'
import { tryRecords } from './platform/try-records'
import type { AnsweredQuestionEntry, LateSendEntry, SettledCardEntry, SettledEntry } from './ports'

type Entry = SettledEntry | LateSendEntry

export function recordAnsweredQuestion(agentSessionId: string, entry: Entry): void {
  if (!agentSessionId || ('questions' in entry && !entry.toolUseId)) return
  tryRecords(sessionRecords(), 'answer', (records) => records.append('answer', agentSessionId, entry))
}

const isEntry = (e: Partial<AnsweredQuestionEntry> | null): e is AnsweredQuestionEntry =>
  !!e &&
  typeof e.toolUseId === 'string' &&
  Array.isArray(e.questions) &&
  (e.answers === null || Array.isArray(e.answers))

const isCard = (e: Partial<Entry> | null): e is SettledCardEntry => !!e && 'card' in e
const isLateSend = (e: Partial<Entry> | null): e is LateSendEntry => !!e && 'sendId' in e
const isSettled = (e: Entry): e is SettledEntry => !isLateSend(e)

export const getAnsweredQuestions = (agentSessionId: string): AnsweredQuestionEntry[] =>
  getSettledEntries(agentSessionId).filter((e) => 'questions' in e)

export const getSettledEntries = (agentSessionId: string): SettledEntry[] =>
  readEntries(agentSessionId).filter(isSettled)

export const getLateSends = (agentSessionId: string): LateSendEntry[] => readEntries(agentSessionId).filter(isLateSend)

const isKnown = (entry: Partial<Entry> | null): boolean =>
  isEntry(entry as Partial<AnsweredQuestionEntry> | null) || isCard(entry) || isLateSend(entry)

function readEntries(agentSessionId: string): Entry[] {
  const kept = tryRecords(sessionRecords(), 'answer', (records) => records.list('answer', agentSessionId).records, [])
  return (kept as Entry[]).filter(isKnown)
}

export function copyAnsweredQuestions(fromAgentSessionId: string, toAgentSessionId: string): void {
  tryRecords(sessionRecords(), 'answer', (records) => records.copy('answer', fromAgentSessionId, toAgentSessionId))
}

export function deleteAnsweredQuestions(agentSessionId: string): void {
  tryRecords(sessionRecords(), 'answer', (records) => records.delete('answer', agentSessionId))
}
