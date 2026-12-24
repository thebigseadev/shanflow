// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { hostname } from 'node:os'
import { join } from 'node:path'
import { PHONE_AVAILABLE, type AgentEvent, type PermissionMode, type PhoneRelayState, type PhoneSharing, type PhoneStatus, type Session, type SessionStatus } from '@shared/protocol'
import { logger } from '../platform/logger'
import { DeviceStore } from './devices'
import type { PhoneVault } from './identity'
import { pairingLink, PairingWindow } from './pairing'
import { PhoneKeys } from './phone-keys'
import { PhoneHub } from './phone-hub'
import { mainT } from '../i18n/main-translator'
import type { UsageCounter } from '../ports'
import { phoneCounter, type PhoneCount } from './phone-usage'
import { AlertSender } from './push/alert-sender'
import type { PushFetch } from './push/web-push'
import { RelayLink } from './relay-link'
import { phoneView, sharingScope, withoutAttachments, type PhoneScope } from './phone-view'
import { PhoneRouter, type PhoneHandlers } from './rpc-router'
import { SessionLedger } from './session-ledger'

export interface PhoneWiring {
  handlers: () => PhoneHandlers
  emit(e: AgentEvent): void
  modeOf(session: Session): PermissionMode
  statusOf(sessionId: string): SessionStatus | undefined
  projectOf(sessionId: string): string | undefined
  projectOfAgent(agentSessionId: string): string | undefined
  observe(sink: { observe(e: AgentEvent): void }): void
  usage?: Pick<UsageCounter, 'count'>
}

export interface PhoneServiceDeps extends Omit<PhoneWiring, 'observe'> {
  userData: string
  vault: PhoneVault
  appVersion: string
  dev?: boolean
  relay?: string
  appOrigin?: string
  hostName?: string
  post?: PushFetch
  log?: (line: string) => void
  coalesceMs?: number
  now?: () => number
}

const RELAY = 'wss://relay.shanflow.dev'
const APP_ORIGIN = 'https://mobile.shanflow.dev'
const hostName = (): string => hostname().replace(/\.local$/, '').slice(0, 64) || 'ShanFlow'
const COALESCE_MS = 50

export class PhoneService {
  private readonly devices: DeviceStore
  private readonly pairing: PairingWindow
  private readonly ledger: SessionLedger
  private readonly router: PhoneRouter
  private readonly scope: PhoneScope
  private readonly alerts: AlertSender
  private readonly count: PhoneCount
  private readonly now: () => number
  private readonly keys: PhoneKeys
  private keysReset = false
  private link: RelayLink | null = null
  private hub: PhoneHub | null = null
  private relayState: PhoneRelayState = 'off'
  private pairUrl: string | null = null
  private expiry: ReturnType<typeof setTimeout> | null = null
  private readonly relay: string
  private readonly appOrigin: string
  private readonly host: string
  private readonly log: (line: string) => void

  public constructor(private readonly d: PhoneServiceDeps) {
    this.now = d.now ?? Date.now
    this.relay = d.relay ?? ((d.dev && process.env.SHANFLOW_PHONE_RELAY) || RELAY)
    this.appOrigin = d.appOrigin ?? ((d.dev && process.env.SHANFLOW_PHONE_APP) || APP_ORIGIN)
    this.host = d.hostName ?? hostName()
    const plog = d.log ? null : logger('phone')
    this.log = d.log ?? ((line) => plog!.info(line))
    this.count = phoneCounter(d.usage, this.log)
    this.devices = new DeviceStore(join(d.userData, 'phone.json'), this.now)
    this.keys = new PhoneKeys(join(d.userData, 'phone-keys.bin'), d.vault, this.log)
    this.alerts = new AlertSender({
      devices: this.devices,
      keys: this.keys,
      handlers: d.handlers,
      hostName: this.host,
      watching: (deviceId, sessionId) => this.hub?.watching(deviceId, sessionId) ?? false,
      post: d.post,
      log: this.log
    })
    this.pairing = new PairingWindow(this.now)
    this.ledger = new SessionLedger(this.now, d.statusOf, (p) => this.devices.shares(p))
    this.scope = sharingScope(this.devices, d)
    this.router = new PhoneRouter(d.handlers, this.ledger, d.modeOf, (p) => this.devices.shares(p))
  }

  public start(): void {
    if (this.on() && this.openKeys(false)) this.settleLink()
  }

  private openKeys(renew: boolean): boolean {
    const opened = this.keys.open(renew)
    if (opened === 'renewed') this.keysReset = this.devices.forgetAll() > 0
    return opened !== 'failed'
  }

  private on(): boolean {
    return PHONE_AVAILABLE && this.devices.enabled
  }

  public stop(): void {
    this.endExpiry()
    this.disconnect()
  }

  private settleLink(): void {
    const needed = this.on() && !this.keys.error && (this.devices.list().length > 0 || this.pairing.isOpen())
    if (needed) this.connect()
    else this.disconnect()
  }

  private disconnect(): void {
    this.hub?.dropAll(false)
    this.link?.stop()
    this.link = this.hub = null
    this.relayState = 'off'
  }

  public observe(event: AgentEvent): void {
    if (!this.on()) return
    try {
      const e = withoutAttachments(event)
      this.ledger.observe(e)
      const seen = phoneView(e, this.scope)
      if (!seen) return
      this.hub?.fanOut(seen)
      this.alerts.observe(seen)
    } catch (err) {
      this.log(`phone observe failed (${err instanceof Error ? err.message : String(err)})`)
    }
  }

  public status(): PhoneStatus {
    this.lapse()
    const connected = this.hub?.connectedIds() ?? new Set<string>()
    const view = this.pairing.view()
    return {
      enabled: this.on() && !this.keys.error,
      ...(this.keys.error ? { error: this.keys.error } : {}),
      ...(this.keysReset ? { keysReset: true as const } : {}),
      relay: this.relayState,
      pairing: view?.state === 'open' ? { state: 'open', url: this.pairUrl ?? '', expiresAt: view.expiresAt } : view,
      devices: this.devices
        .list()
        .map((x) => ({ id: x.id, name: x.name, pairedAt: x.pairedAt, lastSeenAt: x.lastSeenAt, connected: connected.has(x.id), alerts: x.alerts, open: this.hub?.openSessions(x.id) ?? [] })),
      sharing: this.devices.sharing
    }
  }

  public setSharing(sharing: PhoneSharing): void {
    this.devices.setSharing({ mode: sharing.mode === 'only' ? 'only' : 'all', projects: sharing.projects.filter((p) => typeof p === 'string') })
    this.hub?.closeWhere((sid) => !this.scope.session(sid))
    this.observe({ type: 'sessions.refreshed' })
    this.changed()
  }

  public setEnabled(on: boolean): void {
    if (on && !PHONE_AVAILABLE) throw new Error('Phone is unavailable')
    if (on === this.devices.enabled && !this.keys.error) return
    if (on && !this.openKeys(true)) {
      this.count('phone.failed')
      return this.changed()
    }
    this.devices.setEnabled(on)
    if (on) this.count('phone.turnedOn')
    else {
      this.pairing.cancel()
      this.hub?.byeAll('disabled')
      this.keysReset = false
      this.endExpiry()
    }
    this.refresh()
  }

  public startPairing(): { url: string; expiresAt: number } {
    if (!this.on()) throw new Error('Phone is off')
    const id = this.keys.get()
    const { code, expiresAt } = this.pairing.start()
    this.pairUrl = pairingLink(this.appOrigin, id, { code, expiresAt }, { relay: this.relay, name: this.host, lang: mainT().locale })
    this.endExpiry()
    this.expiry = setTimeout(() => this.changed(), expiresAt - this.now() + 1)
    this.refresh()
    this.count('phone.codeOpened')
    return { url: this.pairUrl, expiresAt }
  }

  public cancelPairing(): void {
    this.closePairing('pair-closed')
  }

  public denyPairing(): void {
    this.closePairing('pair-denied')
  }

  public approvePairing(): void {
    const claim = this.pairing.pendingClaim()
    if (!claim) return
    if (this.hub?.admit(claim)) {
      this.pairing.paired(claim.name)
      this.keysReset = false
      this.count('phone.paired')
    } else this.pairing.cancel()
    this.pairUrl = null
    this.endExpiry()
    this.refresh()
  }

  public removeDevice(deviceId: string): void {
    if (!this.devices.remove(deviceId)) return
    this.hub?.byeAll('removed', (d) => d?.id === deviceId)
    this.refresh()
  }

  public setDeviceAlerts(deviceId: string, mode: 'full' | 'plain'): void {
    this.devices.update(deviceId, { alerts: mode })
    this.changed()
  }

  private closePairing(reason: 'pair-closed' | 'pair-denied'): void {
    const claim = this.pairing.cancel()
    if (claim) this.hub?.byeConn(claim.connId, reason)
    this.pairUrl = null
    this.endExpiry()
    this.refresh()
  }

  private lapse(): void {
    if (!this.pairing.overdue()) return
    const claim = this.pairing.lapse()
    if (claim) this.hub?.byeConn(claim.connId, 'pair-closed')
    this.settleLink()
  }

  private endExpiry(): void {
    if (this.expiry) clearTimeout(this.expiry)
    this.expiry = null
  }

  private connect(): void {
    if (this.link) return
    const identity = this.keys.get()
    const link = new RelayLink(this.relay, identity, {
      open: (connId) => this.hub?.open(connId),
      data: (connId, payload) => this.hub?.data(connId, payload),
      close: (connId) => this.hub?.drop(connId, false),
      state: (s) => {
        this.relayState = s
        if (s === 'retrying') this.hub?.dropAll(false)
        this.changed()
      }
    })
    this.hub = new PhoneHub({
      identity,
      devices: this.devices,
      pairing: this.pairing,
      router: this.router,
      ledger: this.ledger,
      send: (kind, connId, payload) => link.send(kind, connId, payload),
      buffered: () => link.buffered(),
      hello: { app: this.d.appVersion, hostName: this.host },
      lang: () => mainT().locale,
      coalesceMs: this.d.coalesceMs ?? COALESCE_MS,
      now: this.now,
      log: this.log,
      count: this.count,
      changed: () => this.changed(),
      waitingLeftOrUnpaired: () => this.refresh(),
      via: (sessionId, id, phone) => this.d.emit({ type: 'phone.via', sessionId, id, phone })
    })
    this.link = link
    link.start()
  }

  private refresh(): void {
    this.settleLink()
    this.changed()
  }

  private changed(): void {
    this.d.emit({ type: 'phone.status', status: this.status() })
  }
}
