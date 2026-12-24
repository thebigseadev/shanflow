// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type {
  AgentEvent,
  ModelId,
  PermissionDecision,
  PermissionRequest,
  RemoteSyncReason,
  RemoteSyncStatus,
  RemoteSyncView,
  SessionStatus
} from '@shared/protocol'
import { remoteSessionUrl } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import type {
  BridgeAttachParams,
  BridgeAttachResult,
  BridgeClose,
  BridgeInboundSink,
  RemoteBridgePort,
  Ports
} from '../../ports'
import { buildAttachParams, clearLink, linkOf, saveConnectedLink, saveLink } from './remote-sync-attach'
import { backfillMirror, bridgeState, gateMirror, reconcileMirror } from './remote-sync-mirror'
import { RemoteSyncRegistry, selfSuperseded } from './remote-sync-registry'

type RemoteSyncPorts = Pick<Ports, 'sessionStore' | 'projectConfig' | 'remoteBridge' | 'transcripts'>
type ConnectedResult = Extract<BridgeAttachResult, { ok: true }>

const REFRESH_SKEW_MS = 5 * 60_000
const MIN_REFRESH_MS = 30_000

export interface RemoteSyncHost {
  modelFor(sessionId: string): ModelId
  isRunning(sessionId: string): boolean
  openGates(sessionId: string): ReadonlyArray<PermissionRequest>
  deliverInbound(sessionId: string, text: string, clientMsgId: string, attachmentLost: boolean): void
  tellNotSent(sessionId: string): void
  answerPermission(sessionId: string, requestId: string, decision: PermissionDecision): void
  interrupt(sessionId: string): void
  setModel(sessionId: string, model: ModelId): void
}

export class RemoteSyncCoordinator implements BridgeInboundSink {
  private readonly registry = new RemoteSyncRegistry()
  private readonly ops = new Map<string, Promise<RemoteSyncStatus>>()

  public constructor(
    private readonly emit: (event: AgentEvent) => void,
    private readonly ports: RemoteSyncPorts,
    private readonly host: RemoteSyncHost
  ) {}

  public start(sessionId: string): Promise<RemoteSyncStatus> {
    return this.enqueue(sessionId, () => this.doStart(sessionId))
  }

  public stop(sessionId: string): Promise<RemoteSyncStatus> {
    return this.enqueue(sessionId, () => this.doStop(sessionId))
  }

  public status(sessionId: string): RemoteSyncStatus {
    return this.snapshot(sessionId)
  }

  public disposeAll(): void {
    for (const sessionId of this.registry.sessionIds()) this.dropSession(sessionId)
  }

  public dropSession(sessionId: string): void {
    this.ops.delete(sessionId)
    const entry = this.registry.drop(sessionId)
    if (!entry) return
    if (entry.refreshTimer) clearTimeout(entry.refreshTimer)
    void this.detachAndPersist(sessionId, entry.cseId)
  }

  private enqueue(sessionId: string, op: () => Promise<RemoteSyncStatus>): Promise<RemoteSyncStatus> {
    const prev = this.ops.get(sessionId)
    const next = prev !== undefined ? prev.then(op, op) : op()
    this.ops.set(
      sessionId,
      next.catch(() => this.snapshot(sessionId))
    )
    return next
  }

  private async doStart(sessionId: string): Promise<RemoteSyncStatus> {
    const entry = this.registry.get(sessionId)
    if (entry && entry.state !== 'off' && entry.state !== 'error') return this.snapshot(sessionId)
    const session = this.ports.sessionStore.getSession(sessionId)
    const bridge = this.ports.remoteBridge
    if (!session) return this.snapshot(sessionId)
    if (!isClaudeSession(session)) {
      this.fail(sessionId, 'engine-unsupported')
      return this.snapshot(sessionId)
    }
    const lostLink = entry?.lostLink === true
    this.registry.set(sessionId, { state: 'connecting', ...(lostLink ? { lostLink } : {}) })
    this.emitStatus(sessionId)
    if (!bridge) {
      this.fail(sessionId, 'not-entitled')
      return this.snapshot(sessionId)
    }
    try {
      const params = await buildAttachParams(this.ports, session, this.host.modelFor(sessionId))
      const result = await bridge.attach(params, this)
      if (this.registry.get(sessionId)?.state !== 'connecting') {
        if (result.ok) void this.detachAndPersist(sessionId, result.cseId)
        return this.snapshot(sessionId)
      }
      if (!result.ok) {
        this.fail(sessionId, result.reason)
        return this.snapshot(sessionId)
      }
      this.markConnected(sessionId, result, params.resume !== undefined ? 'resumed' : lostLink ? 'fresh' : undefined)
      this.backfill(sessionId, params)
    } catch {
      if (this.registry.get(sessionId)?.state === 'connecting') this.fail(sessionId, 'network')
    }
    return this.snapshot(sessionId)
  }

  private async doStop(sessionId: string): Promise<RemoteSyncStatus> {
    const entry = this.registry.get(sessionId)
    if (!entry || entry.state === 'off') return this.snapshot(sessionId)
    this.clearTimer(sessionId)
    this.registry.set(sessionId, { state: 'off', ...(entry.lostLink === true ? { lostLink: true } : {}) })
    this.emitStatus(sessionId)
    await this.detachAndPersist(sessionId, entry.cseId)
    return this.snapshot(sessionId)
  }

  public onInboundPrompt(sessionId: string, text: string, attachmentLost = false): void {
    this.host.deliverInbound(sessionId, text, randomUUID(), attachmentLost)
  }

  public onUnreadablePrompt(sessionId: string): void {
    this.host.tellNotSent(sessionId)
  }

  public onPermissionAnswer(sessionId: string, requestId: string, decision: PermissionDecision): void {
    this.host.answerPermission(sessionId, requestId, decision)
  }

  public onInterrupt(sessionId: string): void {
    this.host.interrupt(sessionId)
  }

  public onSetModel(sessionId: string, model: ModelId): void {
    this.host.setModel(sessionId, model)
  }

  public onUnsupportedControl(_sessionId: string, _control: 'set-max-thinking-tokens'): void {}

  public onClose(sessionId: string, close: BridgeClose): void {
    const entry = this.registry.get(sessionId)
    if (!entry || entry.state === 'off') return
    if (close.reason === 'superseded' && selfSuperseded(entry)) return
    if (entry.state === 'reconnecting') return
    if (close.reconnect) {
      void this.reconnect(sessionId)
      return
    }
    this.fail(sessionId, close.reason)
  }

  public onSessionStatus(sessionId: string, status: SessionStatus): void {
    const entry = this.registry.get(sessionId)
    if (!entry || (entry.state !== 'connected' && entry.state !== 'reconnecting')) return
    const next = bridgeState(status)
    const prev = entry.bridgeState
    this.registry.update(sessionId, { bridgeState: next })
    if (entry.state !== 'connected') return
    const bridge = this.ports.remoteBridge
    if (!bridge) return
    if (next === 'idle' && prev !== undefined && prev !== 'idle') bridge.sendResult(sessionId)
    bridge.reportState(sessionId, next)
  }

  public onGateOpened(sessionId: string, request: PermissionRequest): void {
    this.connected(sessionId)?.mirrorPermission(sessionId, gateMirror(request))
  }

  public onGateSettled(sessionId: string, requestId: string): void {
    const entry = this.registry.get(sessionId)
    if (entry?.state === 'reconnecting') {
      this.registry.update(sessionId, { pendingCancels: [...(entry.pendingCancels ?? []), requestId] })
      return
    }
    this.connected(sessionId)?.cancelPermission(sessionId, requestId)
  }

  private async reconnect(sessionId: string): Promise<void> {
    const bridge = this.ports.remoteBridge
    if (!bridge) return this.fail(sessionId, 'network')
    this.clearTimer(sessionId)
    this.registry.update(sessionId, { state: 'reconnecting', refreshing: true })
    this.emitStatus(sessionId)
    const result = await bridge
      .reconnect(sessionId)
      .catch((): BridgeAttachResult => ({ ok: false, reason: 'network' }))
    if (this.registry.get(sessionId)?.state !== 'reconnecting') return
    if (!result.ok) return this.fail(sessionId, result.reason)
    const cancels = this.registry.get(sessionId)?.pendingCancels ?? []
    this.markConnected(sessionId, result, this.registry.get(sessionId)?.view)
    this.reconcile(sessionId, cancels)
  }

  private markConnected(sessionId: string, result: ConnectedResult, view?: RemoteSyncView): void {
    const wasRefreshing = this.registry.get(sessionId)?.refreshing === true
    this.registry.set(sessionId, {
      state: 'connected',
      cseId: result.cseId,
      url: result.url,
      ...(view !== undefined ? { view } : {}),
      sequenceNum: result.sequenceNum,
      epoch: result.epoch,
      bridgeState: this.host.isRunning(sessionId) ? 'running' : 'idle',
      ...(wasRefreshing ? { refreshedAt: Date.now() } : {})
    })
    saveConnectedLink(this.ports.sessionStore, sessionId, result)
    this.armRefresh(sessionId, result.expiresInSec)
    this.emitStatus(sessionId)
  }

  private backfill(sessionId: string, params: BridgeAttachParams): void {
    const bridge = this.connected(sessionId)
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!bridge || !session) return
    backfillMirror(
      {
        bridge,
        session,
        transcripts: this.ports.transcripts,
        running: this.host.isRunning(sessionId),
        openGates: this.host.openGates(sessionId)
      },
      params
    )
  }

  private reconcile(sessionId: string, cancels: ReadonlyArray<string> = []): void {
    const bridge = this.connected(sessionId)
    if (!bridge) return
    for (const requestId of cancels) bridge.cancelPermission(sessionId, requestId)
    reconcileMirror({
      bridge,
      sessionId,
      running: this.host.isRunning(sessionId),
      openGates: this.host.openGates(sessionId)
    })
  }

  private fail(sessionId: string, reason: RemoteSyncReason): void {
    this.clearTimer(sessionId)
    void this.ports.remoteBridge?.detach(sessionId).catch(() => undefined)
    if (reason === 'creds-invalid') clearLink(this.ports.sessionStore, sessionId)
    const lostLink = reason === 'creds-invalid' || this.registry.get(sessionId)?.lostLink === true
    this.registry.set(sessionId, { state: 'error', reason, ...(lostLink ? { lostLink } : {}) })
    this.emitStatus(sessionId)
  }

  private armRefresh(sessionId: string, expiresInSec: number): void {
    const lifetimeMs = Math.max(expiresInSec, 0) * 1000
    const eager = lifetimeMs > 2 * REFRESH_SKEW_MS ? lifetimeMs - REFRESH_SKEW_MS : lifetimeMs / 2
    const timer = setTimeout(() => void this.reconnect(sessionId), Math.max(eager, MIN_REFRESH_MS))
    timer.unref()
    this.registry.update(sessionId, { refreshTimer: timer, jwtExpiresAt: Date.now() + lifetimeMs })
  }

  private clearTimer(sessionId: string): void {
    const timer = this.registry.get(sessionId)?.refreshTimer
    if (timer) clearTimeout(timer)
  }

  private async detachAndPersist(sessionId: string, cseId?: string): Promise<void> {
    const cursors = await this.ports.remoteBridge?.detach(sessionId).catch(() => undefined)
    if (cseId && cursors) saveLink(this.ports.sessionStore, sessionId, linkOf(cseId, cursors))
  }

  private connected(sessionId: string): RemoteBridgePort | undefined {
    return this.registry.get(sessionId)?.state === 'connected' ? this.ports.remoteBridge : undefined
  }

  private snapshot(sessionId: string): RemoteSyncStatus {
    const entry = this.registry.get(sessionId)
    const url = entry?.url ?? this.savedUrl(sessionId)
    return {
      state: entry?.state ?? 'off',
      ...(entry?.reason !== undefined ? { reason: entry.reason } : {}),
      ...(entry?.state === 'connected' && entry.view !== undefined ? { view: entry.view } : {}),
      ...(url !== undefined ? { url } : {})
    }
  }

  private savedUrl(sessionId: string): string | undefined {
    const cseId = this.ports.sessionStore.getSession(sessionId)?.remoteSync?.cseId
    return cseId !== undefined ? remoteSessionUrl(cseId) : undefined
  }

  private emitStatus(sessionId: string): void {
    this.emit({ type: 'sync.status', sessionId, status: this.snapshot(sessionId) })
  }
}
