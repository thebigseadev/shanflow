// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpAuthOutcome, McpServerStatus } from '@shared/protocol'
import { mcpCliCommand } from '@shared/mcp'
import type { ExternalUrlOpener, McpAuthStart } from '../ports'
import { isTimeout, withTimeout } from '../platform/with-timeout'
import { logger } from '../platform/logger'
import { loopbackPortOpen } from '../platform/loopback-port'
import { ENGINE_ANSWER_MS, type McpProjectHandles, type McpRuntime } from './mcp-project-handles'

export interface SignInWait {
  answerMs: number
  totalMs: number
  pollMs: number
  closedMs: number
  refusedMs: number
  portOpen(port: number): Promise<boolean>
}

const SIGN_IN_WAIT: SignInWait = {
  answerMs: ENGINE_ANSWER_MS,
  totalMs: 305_000,
  pollMs: 1_000,
  closedMs: 65_000,
  refusedMs: 5_000,
  portOpen: loopbackPortOpen
}
const RECONNECT_TIMEOUT_MS = 10_000
const STATUS_TIMEOUT_MS = 3_000

const log = logger('mcp/sign-in')
const step = (name: string, what: string): void => log.info('sign-in ' + name + ': ' + what)

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const failed = (e: unknown): McpAuthOutcome =>
  isTimeout(e) ? { kind: 'failed' } : { kind: 'failed', error: e instanceof Error ? e.message : String(e) }

const QUERY = new RegExp('\\?\\S*', 'g')
const noQuery = (text: string): string => text.replace(QUERY, '?…')

function redirectPort(url: string): string {
  try {
    return new URL(new URL(url).searchParams.get('redirect_uri') ?? '').port || 'none'
  } catch {
    return 'none'
  }
}

const HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function engineRefusesHttp(url: string): boolean {
  const { protocol, hostname } = new URL(url)
  return protocol === 'http:' && !HTTP_HOSTS.has(hostname) && !hostname.endsWith('.localhost')
}

function outcomeText(out: McpAuthOutcome): string {
  if (out.kind === 'signed-in') return 'connected'
  if (out.kind === 'use-terminal') return 'handed to the terminal'
  if (out.kind === 'failed' && out.reason) return 'failed: ' + out.reason
  if (out.kind === 'failed') return out.error ? 'failed: ' + noQuery(out.error) : 'timed out'
  return out.kind
}

async function openPage(opener: ExternalUrlOpener, name: string, url: string): Promise<void> {
  try {
    await opener.open(url)
  } catch (e) {
    log.warn('sign-in ' + name + ': browser open failed: ' + noQuery(e instanceof Error ? e.message : String(e)))
    throw e
  }
  step(name, 'browser opened')
}

function inTerminal(verb: 'login' | 'logout', name: string, cwd: string): McpAuthOutcome {
  return { kind: 'use-terminal', command: mcpCliCommand(verb, name), cwd }
}

async function reconnectAll(handles: McpRuntime[], name: string): Promise<void> {
  await Promise.allSettled(
    handles.map(async (h) => {
      if (h.reconnectMcpServer) await withTimeout(h.reconnectMcpServer(name), RECONNECT_TIMEOUT_MS)
    })
  )
}

async function statusOf(h: McpRuntime, name: string): Promise<McpServerStatus | undefined> {
  if (!h.mcpServerStatus) return undefined
  return (await withTimeout(h.mcpServerStatus(), STATUS_TIMEOUT_MS)).find((s) => s.name === name)
}

export class McpProjectAuth {
  private readonly wait: SignInWait

  public constructor(
    private readonly handles: McpProjectHandles,
    private readonly allRuns: () => McpRuntime[],
    private readonly opener: ExternalUrlOpener | undefined,
    wait: Partial<SignInWait> = {}
  ) {
    this.wait = { ...SIGN_IN_WAIT, ...wait }
  }

  public signIn(projectId: string, projectPath: string, name: string): Promise<McpAuthOutcome> {
    const opener = this.opener
    if (!opener) return Promise.resolve(inTerminal('login', name, projectPath))
    const t0 = Date.now()
    step(name, 'start')
    return this.handles
      .use(projectId, projectPath, async (first): Promise<McpAuthOutcome> => {
        const start: McpAuthStart = (await this.answer(first.mcpAuthenticate?.(name))) ?? { kind: 'unavailable' }
        step(name, 'engine answered ' + start.kind)
        if (start.kind === 'unavailable' || start.kind === 'browser') return inTerminal('login', name, projectPath)
        if (start.kind === 'callback') {
          step(name, 'callback on port ' + redirectPort(start.url))
          await openPage(opener, name, start.url)
          const out = await this.connected(first, name, start.url)
          if (out.kind === 'failed') return out
        }
        await reconnectAll(this.othersThan(first), name)
        return { kind: 'signed-in' }
      })
      .catch(failed)
      .then((out) => {
        step(name, outcomeText(out) + ' after ' + (Date.now() - t0) + ' ms')
        return out
      })
  }

  public signOut(projectId: string, projectPath: string, name: string): Promise<McpAuthOutcome> {
    return this.handles
      .use(projectId, projectPath, async (first): Promise<McpAuthOutcome> => {
        if ((await this.answer(first.mcpClearAuth?.(name))) !== 'cleared') return inTerminal('logout', name, projectPath)
        await reconnectAll(this.othersThan(first), name)
        return { kind: 'signed-out' }
      })
      .catch(failed)
  }

  public reconnect(projectId: string, projectPath: string, name: string): Promise<McpServerStatus | null> {
    return this.handles
      .use(projectId, projectPath, async (first) => {
        await reconnectAll([first, ...this.othersThan(first)], name)
        return (await statusOf(first, name)) ?? null
      })
      .catch(() => null)
  }

  private answer<T>(call: Promise<T> | undefined): Promise<T | undefined> {
    return withTimeout(Promise.resolve(call), this.wait.answerMs)
  }

  private othersThan(first: McpRuntime): McpRuntime[] {
    return this.allRuns().filter((r) => r !== first)
  }

  private async connected(h: McpRuntime, name: string, url: string): Promise<McpAuthOutcome> {
    const port = Number(redirectPort(url))
    const refuses = engineRefusesHttp(url)
    let deadline = Date.now() + this.wait.totalMs
    let closed = false
    for (;;) {
      if ((await statusOf(h, name).catch(() => undefined))?.status === 'connected') return { kind: 'signed-in' }
      if (Date.now() >= deadline) return closed && refuses ? { kind: 'failed', reason: 'needs-https' } : { kind: 'failed' }
      if (port && !closed && !(await this.wait.portOpen(port))) {
        closed = true
        const left = refuses ? this.wait.refusedMs : this.wait.closedMs
        deadline = Math.min(deadline, Date.now() + left)
        step(name, 'callback port closed, waiting ' + left + ' ms more')
      }
      await delay(this.wait.pollMs)
    }
  }
}
