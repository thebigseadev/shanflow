// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { watchFolder } from '../../platform/folder-watch'
import { logger } from '../../platform/logger'
import { conversationsDir } from './agy-data'

const log = logger('antigravity/local')
const SETTLE_MS = 300
const CONVERSATION_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.db(?:-wal|-journal)?$/

export function watchConversations(dataDir: string, onWrite: (agyId: string) => void): () => void {
  const dir = conversationsDir(dataDir)
  if (!existsSync(dir)) return () => {}
  const settling = new Map<string, ReturnType<typeof setTimeout>>()
  const settle = (agyId: string): void => {
    if (settling.has(agyId)) return
    settling.set(agyId, setTimeout(() => (settling.delete(agyId), onWrite(agyId)), SETTLE_MS))
  }
  const stop = watchFolder(dir, { log, label: 'agy conversation' }, (name) => {
    const agyId = CONVERSATION_FILE.exec(name)?.[1]
    if (agyId) settle(agyId)
  })
  return () => {
    stop()
    for (const t of settling.values()) clearTimeout(t)
  }
}
