// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Dirent } from 'fs'
import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import type { MessageRecord } from '../ports'
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import { logger } from '../platform/logger'
import { savedValue } from './saved-value'
import type { SqliteChatStore } from './sqlite/chat-store'
import { messagePair, type MessagePair } from './sqlite/rows'

const clog = logger('chat-store')

const DUAL_WRITE_SKEW_MS = 1000
const MESSAGE_FILE = /^(\d{1,15})\.json$/

interface OldMessage {
  sentAt: number
  message: MessageRecord
}

export async function importLegacyChats(chat: SqliteChatStore, values: SavedValues, projectPaths: string[]): Promise<void> {
  if (savedValue(values, SAVED_VALUE.legacyChatsImported)) return
  let clean = true
  for (const projectPath of new Set(projectPaths)) {
    const legacy = join(projectPath, '.cccoffee', 'chat')
    for (const { name } of await entries(legacy)) {
      const [first, second, more] = name.split('__')
      if (!first || !second || more !== undefined) continue
      const old = await messagesIn(join(legacy, name))
      clean = attempt(() => importPair(chat, messagePair(first, second), old)) && clean
    }
  }
  if (clean) attempt(() => values.set(SAVED_VALUE.legacyChatsImported, true))
}

function attempt(work: () => void): boolean {
  try {
    work()
    return true
  } catch (err) {
    clog.warn('legacy chat import failed; the next start runs it again:', err)
    return false
  }
}

function importPair(chat: SqliteChatStore, pair: MessagePair, old: OldMessage[]): void {
  const kept = chat.messagesOf(pair)
  for (const { sentAt, message } of old) {
    if (!kept.some((k) => sameMessage(k, message))) chat.keepMessage(pair, sentAt, message)
  }
}

async function messagesIn(folder: string): Promise<OldMessage[]> {
  const found: OldMessage[] = []
  for (const { name } of await entries(folder)) {
    const sentAt = MESSAGE_FILE.exec(name)?.[1]
    const message = sentAt && (await readMessage(join(folder, name)))
    if (message) found.push({ sentAt: Number(sentAt), message })
  }
  return found
}

async function readMessage(path: string): Promise<MessageRecord | undefined> {
  try {
    const message = JSON.parse(await readFile(path, 'utf8')) as MessageRecord
    return typeof message.text === 'string' ? message : undefined
  } catch {
    return undefined
  }
}

const entries = (dir: string): Promise<Dirent[]> => readdir(dir, { withFileTypes: true }).catch(() => [])

const sameMessage = (a: MessageRecord, b: MessageRecord): boolean =>
  a.from === b.from &&
  a.to === b.to &&
  a.text === b.text &&
  a.title === b.title &&
  Math.abs(Date.parse(a.at) - Date.parse(b.at)) <= DUAL_WRITE_SKEW_MS
