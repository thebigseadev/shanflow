// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { spawn, type ChildProcessByStdio } from 'child_process'
import type { Readable, Writable } from 'stream'
import { setTimeout as sleep } from 'timers/promises'

export interface ProcessGroupOptions {
  cwd?: string | undefined
  env?: NodeJS.ProcessEnv | undefined
  onStderr?: ((data: string) => void) | undefined
  signal?: AbortSignal | undefined
}

export type PipedChild = ChildProcessByStdio<Writable, Readable, Readable>

export interface ProcessGroup {
  child: PipedChild
  killTree: (signal?: NodeJS.Signals) => boolean
}

export const isSinglePid = (pid: number | undefined): pid is number =>
  pid !== undefined && Number.isInteger(pid) && pid > 1 && pid !== process.pid

export function spawnProcessGroup(command: string, args: string[], options: ProcessGroupOptions = {}): ProcessGroup {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  })
  const { onStderr, signal } = options
  if (onStderr) child.stderr.on('data', (d: Buffer) => onStderr(d.toString()))

  const directKill = child.kill.bind(child)
  const killTree = (sig: NodeJS.Signals = 'SIGTERM'): boolean => {
    const grouped = child.pid !== undefined && killGroup(child.pid, sig)
    try {
      return directKill(sig) || grouped
    } catch {
      return grouped
    }
  }

  if (signal) {
    if (signal.aborted) killTree('SIGKILL')
    else signal.addEventListener('abort', () => killTree('SIGKILL'), { once: true })
  }
  return { child, killTree }
}

export function endWindowsTree(pid: number): void {
  spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }).on('error', () => undefined)
}

const END_GRACE_MS = 5_000
const END_POLL_MS = 50

export async function endProcessTree(pid: number): Promise<void> {
  killGroup(pid, 'SIGTERM')
  if (await goneWithin(pid, END_GRACE_MS)) return
  killGroup(pid, 'SIGKILL')
  await goneWithin(pid, END_GRACE_MS)
}

async function goneWithin(pid: number, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(END_POLL_MS)) if (!isAlive(pid)) return true
  return !isAlive(pid)
}

function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

function killGroup(pid: number, signal: NodeJS.Signals): boolean {
  if (!isSinglePid(pid)) return false
  try {
    if (process.platform === 'win32') {
      endWindowsTree(pid)
    } else {
      process.kill(-pid, signal)
    }
    return true
  } catch {
    return false
  }
}
