// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexWireModel } from '@shared/codex'
import type { TaskEndStatus } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { CrossAgentOutcome, CrossAgentRunner, CrossAgentSink, CrossAgentSpec } from '../ports'
import { authRejected } from './auth-facts'
import { ChildItems } from './child-items'
import { errorCode, startErrorMessage, turnErrorMessage } from './errors'
import { serverTables } from './mcp/status-map'
import type { CodexServerHandle } from './server/supervisor'
import type { CommandLedger } from './command-ledger'
import type { CommandReaper } from './command-reaper'
import { Deferred } from './waiters'
import { SERVER_LOST, TERMINAL_WAIT_MS } from './run-hosts'
import { canonicalPaths, threadConfig, wireEffort } from './options'
import { readLock } from './read-lock'
import { writeLock } from './write-lock'
import { helperTrust } from './project-trust'
import { pluginMcpOff } from './plugins/codex-plugins'
import { historyFromTurns } from './replay'
import { failClosedReply } from './server-requests'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ServerRequest } from './server/protocol/ServerRequest'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { Turn } from './server/protocol/v2/Turn'
import type { RpcConnection, ServerRequestReply } from './server/rpc'
import type { ThreadListener, ThreadRouter } from './thread-router'

const log = logger('codex/cross-agent')

export interface CrossAgentDeps {
  server(): Promise<CodexServerHandle>
  ledger: CommandLedger
  reaper: CommandReaper
  router: Pick<ThreadRouter, 'attach' | 'forget'>
  signInRejected(modelProvider: string): void
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class CodexCrossAgents implements CrossAgentRunner {
  public constructor(private readonly deps: CrossAgentDeps) {}

  public async runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
    const run = new CrossThread(spec, sink)
    let threadId: string | undefined
    let server: CodexServerHandle | undefined
    const stop = (): void => run.settle('stopped')
    spec.signal.addEventListener('abort', stop, { once: true })
    let detach = (): void => undefined
    try {
      spec.signal.throwIfAborted()
      server = await this.deps.server()
      const { rpc } = server
      const { cwd, additionalDirectories } = canonicalPaths({ cwd: spec.cwd, additionalDirectories: spec.writes ? spec.gitRoots ?? [] : [] })
      const model = codexWireModel(spec.model)
      const mcpOff = await userMcpOff(rpc, cwd)
      const trust = await helperTrust(rpc, cwd)
      spec.signal.throwIfAborted()
      const write = spec.writes ? writeLock(cwd, additionalDirectories, spec.network === true, !!spec.bypass) : undefined
      const lock = readLock()
      const { thread, modelProvider } = await rpc.request('thread/start', {
        cwd,
        ephemeral: true,
        approvalPolicy: 'never',
        ...(write ? write.thread : lock.sandbox),
        ...(model ? { model } : {}),
        config: { ...threadConfig(cwd, additionalDirectories, trust), ...mcpOff, ...(write ?? lock).config }
      })
      threadId = thread.id
      detach = this.deps.router.attach(thread.id, run)
      if (spec.signal.aborted) return run.outcome()
      const input = [{ type: 'text' as const, text: spec.prompt, text_elements: [] }]
      run.turnId = (await rpc.request('turn/start', { threadId: thread.id, input, ...(write && { approvalPolicy: 'never', ...write.turn }), effort: wireEffort(spec.effort), summary: 'auto' })).turn.id
      await run.done
      if (run.signInRejected) this.deps.signInRejected(modelProvider)
      return run.outcome()
    } catch (err) {
      if (!spec.signal.aborted) log.warn(`[${spec.parentSessionId.slice(0, 8)}] cross agent ${spec.taskId} failed (${errorCode(err)})`, errorText(err))
      run.settle(spec.signal.aborted ? 'stopped' : 'failed', startErrorMessage(err))
      return run.outcome()
    } finally {
      spec.signal.removeEventListener('abort', stop)
      if (server && threadId) await this.close(server, threadId, run, detach)
    }
  }

  private async close(server: CodexServerHandle, threadId: string, run: CrossThread, detach: () => void): Promise<void> {
    try {
      if (run.turnId && !run.ended) {
        await server.rpc.request('turn/interrupt', { threadId, turnId: run.turnId }).catch(() => undefined)
        await run.terminal.within(TERMINAL_WAIT_MS, undefined)
      }
      await this.reap(server, threadId)
    } finally {
      await closeEphemeral(server.rpc, threadId, undefined)
      detach()
      this.deps.router.forget(threadId)
    }
  }

  private async reap({ rpc, pid }: CodexServerHandle, threadId: string): Promise<void> {
    const { ledger, reaper } = this.deps
    const targets = ledger.openIn([threadId])
    if (!targets.length) return
    const result = pid === undefined ? undefined : await reaper.reap(pid, targets, ledger.openOutside([threadId]))
    if (result?.unmatched.length === 0 || !ledger.openIn([threadId]).length) return
    await rpc.request('thread/archive', { threadId }).then(() => rpc.request('thread/unarchive', { threadId })).catch((err: unknown) => log.warn(errorText(err)))
  }
}

export async function closeEphemeral(rpc: RpcConnection, threadId: string, running: string | undefined): Promise<void> {
  if (running !== undefined) await rpc.request('turn/interrupt', { threadId, turnId: running }).catch(() => undefined)
  await rpc.request('thread/unsubscribe', { threadId }).catch(() => undefined)
}

export async function userMcpOff(rpc: RpcConnection, cwd: string): Promise<Record<string, boolean>> {
  const { config, layers } = await rpc.request('config/read', { cwd, includeLayers: true })
  const definedIn = (project: boolean): Set<string> =>
    new Set((layers ?? []).filter((l) => (l.name.type === 'project') === project).flatMap((l) => Object.keys(serverTables(l.config))))
  const [projects, others] = [definedIn(true), definedIn(false)]
  const loads = (name: string): boolean => !projects.has(name) || others.has(name)
  const names = Object.keys(serverTables(config)).filter((n) => !n.includes('.') && loads(n))
  return { ...Object.fromEntries(names.map((n) => [`mcp_servers.${n}.enabled`, false])), 'apps._default.enabled': false, ...(await pluginMcpOff(rpc, cwd)) }
}

class CrossThread implements ThreadListener {
  public turnId = ''
  public ended = false
  public signInRejected = false
  public readonly terminal = new Deferred<void>()
  private readonly items: ThreadItem[] = []
  private readonly steps: ChildItems
  private readonly startedAt = Date.now()
  private tokens = 0
  private status: TaskEndStatus | undefined
  private failure: string | undefined
  private resolve: () => void = () => undefined
  public readonly done = new Promise<void>((r) => (this.resolve = r))

  public constructor(
    private readonly spec: CrossAgentSpec,
    private readonly sink: CrossAgentSink
  ) {
    this.steps = new ChildItems({ sessionId: spec.parentSessionId, turnId: spec.taskId, cwd: spec.cwd, childThreadId: spec.taskId })
  }

  public onNotification(n: ServerNotification): void {
    for (const e of this.steps.accept(n, false)) this.sink.emit(e)
    if (n.method === 'item/completed') {
      this.items.push(n.params.item)
      this.progress()
    } else if (n.method === 'thread/tokenUsage/updated') {
      this.tokens = n.params.tokenUsage.total.totalTokens
      this.progress()
    } else if (n.method === 'turn/completed') {
      this.ended = true
      this.terminal.resolve()
      const { status, error } = n.params.turn
      this.signInRejected = authRejected(error?.codexErrorInfo)
      this.settle(status === 'completed' ? 'completed' : status === 'interrupted' ? 'stopped' : 'failed', error ? turnErrorMessage(error) : undefined)
    }
  }

  public onServerRequest(req: ServerRequest): Promise<ServerRequestReply> {
    return Promise.resolve(failClosedReply(req))
  }

  public onServerLost(): void {
    this.terminal.resolve()
    this.settle('failed', SERVER_LOST)
  }

  public settle(status: TaskEndStatus, failure?: string): void {
    if (this.status) return
    this.status = status
    this.failure = failure
    for (const e of this.steps.settle(status === 'completed' ? 'completed' : 'interrupted')) this.sink.emit(e)
    this.resolve()
  }

  public outcome(): CrossAgentOutcome {
    const status = this.status ?? 'failed'
    const answer = this.steps.lastAnswer() ?? ''
    const turn: Turn = { id: this.turnId, clientTurnId: null, rootTurnId: null, items: this.items, itemsView: 'full', status: 'completed', error: null, startedAt: null, completedAt: null, durationMs: null }
    const history = this.items.length ? historyFromTurns([turn], { cwd: this.spec.cwd, partials: {}, child: true }) : []
    const text = status === 'failed' ? this.failure || answer || 'It ended without a reply.' : answer
    return { status, text, history, usage: this.usage() }
  }

  private progress(): void {
    this.sink.progress(this.usage(), this.steps.toolStats().lastToolName)
  }

  private usage() {
    return { totalTokens: this.tokens, toolUses: this.steps.toolStats().toolUses, durationMs: Date.now() - this.startedAt }
  }
}
