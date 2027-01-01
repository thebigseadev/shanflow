// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { spawn, type ChildProcess } from 'child_process'
import { homedir } from 'os'
import type { PushFailure } from '@shared/protocol'
import { programPath } from '../../platform/program-path'
import type { PushFixOutcome } from '../../ports/vcs-service'
import { hostToolEnv } from './host-tool-env'
import { DIAG_TIMEOUT_MS, runTool, toolEnv, type GitRun } from './net-env'
import { cached, clearGhCache } from './tool-cache'

const QUIET = { NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0', GH_NO_UPDATE_NOTIFIER: '1' }
const CODE_TIMEOUT_MS = 15_000
const SIGN_IN_TIMEOUT_MS = 15 * 60_000

export async function gh(args: string[], opts: { cwd?: string; timeoutMs?: number } = {}): Promise<GitRun> {
  return runTool('gh', args, { cwd: opts.cwd ?? homedir(), env: { ...(await hostToolEnv('gh')), ...QUIET }, timeoutMs: opts.timeoutMs ?? DIAG_TIMEOUT_MS })
}

export const ghInstalled = (): Promise<boolean> =>
  cached('installed', async () => (await gh(['--version'], { timeoutMs: 5_000 })).ok)

export const ghSignedIn = async (): Promise<boolean> =>
  (await ghInstalled()) && cached('signed-in', async () => (await gh(['auth', 'status', '-h', 'github.com'])).ok)

export function parseDeviceCode(out: string): { code: string; url: string } | null {
  const code = /one-time code: ([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(out)?.[1]
  const url = /(https:\/\/\S+\/login\/device)/.exec(out)?.[1]
  return code && url ? { code, url } : null
}

interface SignIn {
  child: ChildProcess
  done: Promise<number | null>
  cancelled: boolean
}

let pending: SignIn | null = null

const notFinished = (remote: string): PushFixOutcome => ({
  kind: 'failed',
  failure: {
    reason: 'https-auth',
    fixes: ['github-sign-in', 'retry'],
    remote,
    url: 'https://github.com',
    detail: "GitHub sign-in didn't finish"
  } satisfies PushFailure
})

export async function startSignIn(remote: string): Promise<PushFixOutcome> {
  cancelSignIn()
  const env = { ...(await toolEnv()), ...QUIET }
  const child = spawn(programPath('gh', env), ['auth', 'login', '--web', '-h', 'github.com', '-p', 'https'], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  })
  const done = new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null))
    child.on('close', (code) => resolve(code))
  })
  const run: SignIn = { child, done, cancelled: false }
  pending = run
  child.stdin?.on('error', () => {})
  return new Promise((resolve) => {
    let out = ''
    let entered = false
    let settled = false
    const finish = (r: PushFixOutcome): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(r)
    }
    const timer = setTimeout(() => {
      cancelSignIn()
      finish(notFinished(remote))
    }, CODE_TIMEOUT_MS)
    const onData = (b: Buffer): void => {
      if (settled) return
      out += b.toString()
      if (!entered && out.includes('Press Enter')) {
        entered = true
        child.stdin?.write('\n')
      }
      const found = parseDeviceCode(out)
      if (found) finish({ kind: 'device-code', ...found })
    }
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    void done.then(() => finish(notFinished(remote)))
  })
}

export async function waitSignIn(remote: string): Promise<PushFixOutcome> {
  const run = pending
  if (!run) return { kind: 'cancelled' }
  let timer: NodeJS.Timeout | undefined
  const expired = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), SIGN_IN_TIMEOUT_MS)))
  const code = await Promise.race([run.done, expired])
  clearTimeout(timer)
  if (pending === run) pending = null
  if (run.cancelled) return { kind: 'cancelled' }
  if (code !== 0) {
    run.child.kill()
    return notFinished(remote)
  }
  await gh(['auth', 'setup-git', '-h', 'github.com'])
  clearGhCache()
  return { kind: 'signed-in' }
}

export function cancelSignIn(): PushFixOutcome {
  const run = pending
  pending = null
  if (run) {
    run.cancelled = true
    run.child.kill()
  }
  return { kind: 'cancelled' }
}
