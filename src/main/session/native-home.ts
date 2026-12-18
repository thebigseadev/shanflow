// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
// Where a ShanFlow session lives in its own engine's app: the transcript file
// the engine keeps, and the command that reopens it there.
import { existsSync, readdirSync } from 'fs'
import { join, resolve, sep } from 'path'

export interface NativeResume {
  bin: string
  args: string[]
}

export interface NativeHome {
  file?: string | undefined
  resume?: NativeResume | undefined
}

/** Session ids go onto a command line, so only plain id characters pass. */
export const SAFE_SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export const isSafeSessionId = (id: string | undefined): id is string => !!id && SAFE_SESSION_ID.test(id)

/** Codex keeps rollouts in YYYY/MM/DD folders; stop after this many day folders. */
export const MAX_ROLLOUT_DAY_DIRS = 400

type ListDir = (dir: string) => string[]

const listDir: ListDir = (dir) => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

const newestFirst = (list: ListDir, dir: string): string[] => list(dir).filter((n) => /^\d+$/.test(n)).sort().reverse()

export function findCodexRollout(root: string, threadId: string, list: ListDir = listDir): string | undefined {
  if (!isSafeSessionId(threadId)) return undefined
  const suffix = `-${threadId}.jsonl`
  let visited = 0
  for (const year of newestFirst(list, root)) {
    for (const month of newestFirst(list, join(root, year))) {
      for (const day of newestFirst(list, join(root, year, month))) {
        if (++visited > MAX_ROLLOUT_DAY_DIRS) return undefined
        const dir = join(root, year, month, day)
        const hit = list(dir).find((n) => n.startsWith('rollout-') && n.endsWith(suffix))
        if (hit) return join(dir, hit)
      }
    }
  }
  return undefined
}

export function claudeNativeHome(agentSessionId: string | undefined, transcript: (id: string) => string, bin: string | undefined): NativeHome {
  if (!isSafeSessionId(agentSessionId)) return {}
  const file = transcript(agentSessionId)
  return {
    ...(existsSync(file) ? { file } : {}),
    ...(bin ? { resume: { bin, args: ['--resume', agentSessionId] } } : {})
  }
}

/**
 * agy's CLI resumes only conversations in its own store (the first data dir);
 * the IDE's conversations show as a file but cannot be reopened with `agy --resume`.
 */
export function agyNativeHome(file: string | undefined, cliDir: string, bin: string | undefined, cid: string): NativeHome {
  const inCli = !!file && resolve(file).toLowerCase().startsWith(resolve(cliDir).toLowerCase() + sep)
  return {
    ...(file ? { file } : {}),
    ...(inCli && bin && isSafeSessionId(cid) ? { resume: { bin, args: ['--resume', cid] } } : {})
  }
}

export interface TerminalSpec {
  cmd: string
  args: string[]
  options: { cwd?: string }
}

const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`
const shQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`

/** Opens a new terminal window in `cwd` running the engine's own resume command. */
export function resumeTerminalSpec(platform: NodeJS.Platform, cwd: string, resume: NativeResume): TerminalSpec | undefined {
  if (!resume.args.every((a) => /^[A-Za-z0-9._-]+$/.test(a))) return undefined
  if (platform === 'win32') {
    const line = `& ${psQuote(resume.bin)} ${resume.args.join(' ')}`
    return { cmd: 'cmd', args: ['/c', 'start', '', 'powershell', '-NoExit', '-Command', line], options: { cwd } }
  }
  const line = `cd ${shQuote(cwd)} && ${shQuote(resume.bin)} ${resume.args.join(' ')}`
  if (platform === 'darwin') {
    const script = `tell application "Terminal" to do script ${JSON.stringify(line)}`
    return { cmd: 'osascript', args: ['-e', script, '-e', 'tell application "Terminal" to activate'], options: {} }
  }
  return { cmd: 'x-terminal-emulator', args: ['-e', 'sh', '-c', `${line}; exec sh`], options: { cwd } }
}
