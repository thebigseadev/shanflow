// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import type { AnsweredQuestionEntry, LateSendEntry, SettledCardEntry, SettledEntry } from './ports'
import { appendLines } from './platform/append-lines'

let dirReady = false

function dir(): string {
  const d = join(app.getPath('userData'), 'answered-questions')
  if (!dirReady) {
    if (!existsSync(d)) mkdirSync(d, { recursive: true })
    dirReady = true
  }
  return d
}

const pathCache = new Map<string, string>()

function file(agentSessionId: string): string {
  const cached = pathCache.get(agentSessionId)
  if (cached) return cached
  const safe = agentSessionId.replace(/[^a-zA-Z0-9_-]/g, '-')
  const p = join(dir(), `${safe}.jsonl`)
  pathCache.set(agentSessionId, p)
  return p
}

export function recordAnsweredQuestion(agentSessionId: string, entry: SettledEntry | LateSendEntry): void {
  if (!agentSessionId || ('questions' in entry && !entry.toolUseId)) return
  try {
    appendLines(file(agentSessionId), JSON.stringify(entry) + '\n')
  } catch {}
}

const isEntry = (e: Partial<AnsweredQuestionEntry> | null): e is AnsweredQuestionEntry =>
  !!e &&
  typeof e.toolUseId === 'string' &&
  Array.isArray(e.questions) &&
  (e.answers === null || Array.isArray(e.answers))

type Entry = SettledEntry | LateSendEntry

const isCard = (e: Partial<Entry> | null): e is SettledCardEntry => !!e && 'card' in e
const isLateSend = (e: Partial<Entry> | null): e is LateSendEntry => !!e && 'sendId' in e
const isSettled = (e: Entry): e is SettledEntry => !isLateSend(e)

export const getAnsweredQuestions = (agentSessionId: string): AnsweredQuestionEntry[] =>
  getSettledEntries(agentSessionId).filter((e) => 'questions' in e)

export const getSettledEntries = (agentSessionId: string): SettledEntry[] =>
  readEntries(agentSessionId).filter(isSettled)

export const getLateSends = (agentSessionId: string): LateSendEntry[] => readEntries(agentSessionId).filter(isLateSend)

function readEntries(agentSessionId: string): Entry[] {
  if (!agentSessionId) return []
  const f = file(agentSessionId)
  if (!existsSync(f)) return []
  const out: Entry[] = []
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try {
      const e = JSON.parse(line) as Partial<Entry> | null
      if (isEntry(e as Partial<AnsweredQuestionEntry> | null) || isCard(e) || isLateSend(e)) out.push(e as Entry)
    } catch {
    }
  }
  return out
}

export function copyAnsweredQuestions(fromAgentSessionId: string, toAgentSessionId: string): void {
  for (const entry of readEntries(fromAgentSessionId)) recordAnsweredQuestion(toAgentSessionId, entry)
}

export function deleteAnsweredQuestions(agentSessionId: string): void {
  if (!agentSessionId) return
  const f = file(agentSessionId)
  try {
    rmSync(f, { force: true })
  } catch {}
  pathCache.delete(agentSessionId)
}
