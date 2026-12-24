// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { logger } from '../platform/logger'
import { endProcessTree } from '../platform/process-group'
import { psProcessTable, type ProcessRow, type ProcessTable } from '../platform/process-table'
import { claudeConfigDir } from '../transcript'

const log = logger('agent/leftover')

const APP_ENTRYPOINT = 'sdk-ts'
const START_TOLERANCE_MS = 10_000

interface EngineFile {
  pid: number
  sessionId: string
  startedAt: number
  entrypoint: string
}

export interface LeftoverDeps {
  table: Pick<ProcessTable, 'list'>
  end: (pid: number) => Promise<void>
}

export async function endLeftoverEngine(agentSessionId: string, deps: LeftoverDeps = { table: psProcessTable, end: endProcessTree }): Promise<void> {
  const files = (await engineFiles()).filter((f) => f.sessionId === agentSessionId && f.entrypoint === APP_ENTRYPOINT)
  if (!files.length) return
  const rows = await deps.table.list()
  for (const { pid } of files.filter((f) => isLeftover(f, rows))) {
    log.info(`ending engine ${pid}, left behind on ${agentSessionId.slice(0, 8)} by an app that is gone`)
    await deps.end(pid)
  }
}

function isLeftover(file: EngineFile, rows: ProcessRow[]): boolean {
  const engine = rows.find((r) => r.pid === file.pid)
  if (!engine || Math.abs(engine.startedAtMs - file.startedAt) > START_TOLERANCE_MS) return false
  return engine.ppid === 1 || !rows.some((r) => r.pid === engine.ppid)
}

async function engineFiles(): Promise<EngineFile[]> {
  const dir = join(claudeConfigDir(), 'sessions')
  const names = await readdir(dir).catch(() => [])
  const read = names.filter((n) => n.endsWith('.json')).map(async (name) => {
    try {
      return [JSON.parse(await readFile(join(dir, name), 'utf8')) as EngineFile]
    } catch {
      return []
    }
  })
  return (await Promise.all(read)).flat()
}
