// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../platform/logger'
import type { ProcessRow, ProcessTable } from '../platform/process-table'
import { DESKTOP_APP } from './codex-desktop'
import { ANALYTICS_OFF } from './env'

const KINDS = ['desktop app', 'terminal', 'editor extension', 'background service', 'left over from ShanFlow', 'other'] as const
type Kind = (typeof KINDS)[number]

const CLI = /^"?(?:(?:\.{1,2}|[A-Za-z]:)?[\\/](?:(?:(?! (?:[\\/-]|[A-Za-z]:))[^"])*?[\\/])?)?codex(?:\.exe)?"?(?=\s|$)(.*)$/
const SERVER = /^\s*(?:-\S+\s+\S+\s+)*app-server(?=\s|$)(.*)$/
const EXTENSION = /[\\/]extensions[\\/]openai\./i

const log = logger('codex/other')

export async function otherCodexRunning(table: ProcessTable, ownServerPid: number | undefined, appPid: number): Promise<string> {
  const rows = await table.list().catch((): ProcessRow[] => [])
  const byPid = new Map(rows.map((row) => [row.pid, row]))
  if (ownServerPid === undefined || !byPid.has(ownServerPid)) return "couldn't check"
  const found = new Set(rows.filter((row) => !lineOf(row, byPid).some((r) => r.pid === ownServerPid)).map((row) => kindOf(row, byPid, appPid)))
  return KINDS.filter((kind) => found.has(kind)).join(', ') || 'none'
}

export async function logOtherCodex(table: ProcessTable, ownServerPid: number | undefined): Promise<void> {
  log.debug(`conversation open elsewhere; other Codex running: ${await otherCodexRunning(table, ownServerPid, process.pid)}`)
}

function kindOf(row: ProcessRow, byPid: Map<number, ProcessRow>, appPid: number): Kind | undefined {
  if (lineOf(row, byPid).some((r) => DESKTOP_APP.test(r.command))) return 'desktop app'
  const args = CLI.exec(row.command)?.[1]
  if (args === undefined) return undefined
  const serverArgs = SERVER.exec(args)?.[1]
  return serverArgs === undefined ? 'terminal' : serverKind(row, serverArgs, byPid.has(row.ppid) && row.ppid > 1 && row.ppid !== appPid)
}

function serverKind({ command }: ProcessRow, args: string, inUse: boolean): Kind | undefined {
  if (/^\s+daemon\b/.test(args)) return undefined
  if (args.includes('--listen unix://')) return 'background service'
  if (EXTENSION.test(command)) return 'editor extension'
  return args.includes(ANALYTICS_OFF) && !inUse ? 'left over from ShanFlow' : 'other'
}

function lineOf(row: ProcessRow, byPid: Map<number, ProcessRow>): ProcessRow[] {
  const line: ProcessRow[] = []
  for (let r: ProcessRow | undefined = row; r && !line.includes(r); r = byPid.get(r.ppid)) line.push(r)
  return line
}
