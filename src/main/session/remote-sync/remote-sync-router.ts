// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, RemoteSyncStatus } from '@shared/protocol'
import { capsOf, sessionEngine } from '@shared/engines'
import type { Ports, RemoteOpenFacts } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { RemoteSyncCoordinator } from './remote-sync-coordinator'

type RouterPorts = Pick<Ports, 'sessionStore' | 'codexEngine' | 'antigravityEngine' | 'usage' | 'providers'>
type Route = 'claude' | 'codex' | 'session' | 'none'
interface Try {
  readonly engine: AgentEngine
  readonly unfollow?: (() => void) | undefined
}

const UNSUPPORTED: RemoteSyncStatus = { state: 'error', reason: 'engine-unsupported' }

export function remoteOpenFacts(store: Pick<Ports['sessionStore'], 'getSession'>, config: Pick<TurnConfigResolver, 'resolveTurnConfig'>, sessionId: string): RemoteOpenFacts | undefined {
  const session = store.getSession(sessionId)
  if (session?.agentSessionId === undefined) return undefined
  return { ...config.resolveTurnConfig(session, {}), sessionId, resume: session.agentSessionId }
}

export class RemoteSyncRouter {
  private readonly tries = new Map<string, Try>()

  public constructor(
    private readonly claude: Pick<RemoteSyncCoordinator, 'start' | 'stop' | 'status' | 'dropSession'>,
    private readonly ports: RouterPorts,
    private readonly facts: (sessionId: string) => RemoteOpenFacts | undefined = () => undefined
  ) {}

  public async start(sessionId: string): Promise<RemoteSyncStatus> {
    const route = this.route(sessionId)
    const before = this.status(sessionId)
    if (route === 'claude' && this.ports.providers?.hasKey('claude')) return before
    if (before.state === 'off' || before.state === 'error') this.beginTry(route, sessionId)
    const status = await this.turnOn(route, sessionId)
    if (route !== 'codex') this.settle(this.tryKey(route, sessionId), status)
    return status
  }

  public stop(sessionId: string): Promise<RemoteSyncStatus> {
    this.endTry(this.tryKey(this.route(sessionId), sessionId))
    switch (this.route(sessionId)) {
      case 'claude':
        return this.claude.stop(sessionId)
      case 'codex':
        return this.ports.codexEngine!.remote.setWanted(false)
      case 'session':
        return this.sessionRemote().stop(sessionId)
      case 'none':
        return Promise.resolve(UNSUPPORTED)
    }
  }

  public dropSession(sessionId: string): void {
    this.endTry(sessionId)
    this.claude.dropSession(sessionId)
  }

  public status(sessionId: string): RemoteSyncStatus {
    switch (this.route(sessionId)) {
      case 'claude':
        return this.claude.status(sessionId)
      case 'codex':
        return this.ports.codexEngine!.remote.status()
      case 'session':
        return this.sessionRemote().status(sessionId)
      case 'none':
        return UNSUPPORTED
    }
  }

  private route(sessionId: string): Route {
    const session = this.ports.sessionStore.getSession(sessionId)
    const remote = session ? capsOf(sessionEngine(session)).remote : 'claude-bridge'
    if (remote === 'claude-bridge') return 'claude'
    if (remote === 'session-command') return this.ports.antigravityEngine?.sessionRemote ? 'session' : 'none'
    return remote === 'codex-env' && this.ports.codexEngine ? 'codex' : 'none'
  }

  private sessionRemote(): NonNullable<NonNullable<RouterPorts['antigravityEngine']>['sessionRemote']> {
    return this.ports.antigravityEngine!.sessionRemote!
  }

  private async turnOn(route: Route, sessionId: string): Promise<RemoteSyncStatus> {
    switch (route) {
      case 'claude':
        return this.claude.start(sessionId)
      case 'codex':
        return this.ports.codexEngine!.remote.setWanted(true)
      case 'session': {
        const facts = this.facts(sessionId)
        return facts ? this.sessionRemote().start(facts) : UNSUPPORTED
      }
      case 'none':
        return UNSUPPORTED
    }
  }

  private tryKey(route: Route, sessionId: string): string {
    return route === 'codex' ? route : sessionId
  }

  private beginTry(route: Route, sessionId: string): void {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return
    const key = this.tryKey(route, sessionId)
    const engine = sessionEngine(session)
    const unfollow = route === 'codex' ? this.ports.codexEngine!.remote.onStatus((status) => this.settle(key, status)) : undefined
    this.endTry(key)
    this.tries.set(key, { engine, unfollow })
    this.ports.usage?.count('remote.tried', { engine })
  }

  private endTry(key: string): Try | undefined {
    const ended = this.tries.get(key)
    this.tries.delete(key)
    ended?.unfollow?.()
    return ended
  }

  private settle(key: string, { state, reason }: RemoteSyncStatus): void {
    if (state === 'connecting' || state === 'reconnecting') return
    const engine = this.endTry(key)?.engine
    if (!engine || state === 'off') return
    if (state === 'connected') this.ports.usage?.count('remote.connected', { engine })
    else this.ports.usage?.count('remote.failed', { engine, ...(reason ? { reason } : {}) })
  }
}
