// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync, watch, type FSWatcher } from 'fs'
import { readdir, stat } from 'fs/promises'
import { join } from 'path'
import type { Logger } from './logger'

const RESTART_MS = 60_000
const CLOCK_SLACK_MS = 1_000

export interface FolderWatchOptions {
  log: Logger
  label: string
  recursive?: boolean
  create?: boolean
}

export function watchFolder(dir: string, options: FolderWatchOptions, onChange: (name: string) => void): () => void {
  const { log, label, recursive = false, create = false } = options
  let watcher: FSWatcher | undefined
  let restart: NodeJS.Timeout | undefined
  let downSince: number | undefined
  let stopped = false

  const failed = (e: unknown): void => {
    if (downSince === undefined) {
      downSince = Date.now()
      log.warn(`${label} watch failed, starting it again every minute: ${e instanceof Error ? e.message : e}`)
    }
    restart = setTimeout(start, RESTART_MS)
    restart.unref()
  }

  const start = (): void => {
    try {
      watcher = watch(dir, { recursive }, (_event, name) => {
        if (name) onChange(name)
      })
      watcher.on('error', failed)
    } catch (e) {
      return failed(e)
    }
    if (downSince === undefined) return
    const since = downSince - CLOCK_SLACK_MS
    downSince = undefined
    void changedSince(dir, recursive, since, (name) => {
      if (!stopped) onChange(name)
    })
  }

  try {
    if (create) mkdirSync(dir, { recursive: true })
  } catch (e) {
    log.warn(`${label} folder not made: ${e instanceof Error ? e.message : e}`)
  }
  start()
  return () => {
    stopped = true
    clearTimeout(restart)
    watcher?.close()
  }
}

async function changedSince(dir: string, recursive: boolean, since: number, onChange: (name: string) => void): Promise<void> {
  for (const name of await readdir(dir, { recursive }).catch(() => [])) {
    const info = await stat(join(dir, name)).catch(() => undefined)
    if (info?.isFile() && info.ctimeMs >= since) onChange(name)
  }
}
