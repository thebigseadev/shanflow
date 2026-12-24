// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { EXTENSION_BROWSERS, type ChromeExtensionStatus, type ExtensionStore } from '@shared/protocol'
import type { ChromeExtension, ProfileLink } from '../../ports'
import { atomicWriteSync } from '../../platform/atomic-write'
import { logger } from '../../platform/logger'
import { HostConnection } from './host-connection'
import { frame } from './host-framing'
import { ProfileBook, type ProfileRecord } from './profile-book'
import { ProfileSeats, SEAT_WAITS, type SeatWaits } from './profile-seats'
import type { StorePages } from './store-pages'
import { channelPath, helloFile, hostDir } from './native-host/paths'

const log = logger('browser/chrome')

const TOKEN_MS = 5_000
const MAX_ID = 64

export { ChromeCommandError, ChromeUnavailable } from './host-connection'

export interface ChromeBridgeOptions {
  userData: string
  folder: string
  stores?: StorePages | undefined
  appOf?: ((store: ExtensionStore) => string | undefined) | undefined
  ownNamesOf?: ((rows: readonly ProfileRecord[]) => Promise<Record<string, string>>) | undefined
  platform?: NodeJS.Platform
  channel?: string
  waits?: SeatWaits
}

export class ChromeBridge implements ChromeExtension {
  private readonly platform: NodeJS.Platform
  private readonly channel: string
  private readonly knownFile: string
  private isKnown: boolean
  private server: net.Server | undefined
  private enabled = true
  private token = ''
  private readonly open = new Set<HostConnection>()
  private readonly book: ProfileBook
  private readonly seats: ProfileSeats
  private readonly statusListeners = new Set<(status: ChromeExtensionStatus) => void>()

  public constructor(private readonly opts: ChromeBridgeOptions) {
    this.platform = opts.platform ?? process.platform
    this.channel = opts.channel ?? channelPath(opts.userData, this.platform)
    this.knownFile = join(opts.userData, 'browser-extension-known')
    this.isKnown = existsSync(this.knownFile)
    this.book = new ProfileBook(profileFile(join(opts.userData, 'browser-profiles.json')))
    this.seats = new ProfileSeats(this.book, opts.waits ?? SEAT_WAITS, () => this.changed())
  }

  public async start(): Promise<void> {
    mkdirSync(this.opts.userData, { recursive: true })
    if (this.windows()) this.writeHello()
    else rmSync(this.channel, { force: true })
    const server = net.createServer((socket) => this.accept(socket))
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.channel, () => resolve())
    })
    if (!this.windows()) chmodSync(this.channel, 0o600)
    this.server = server
  }

  public status(): ChromeExtensionStatus {
    const live = this.seats.live()
    const browser = live[0] && this.book.get(live[0])?.browser
    const stores = this.opts.stores && (Object.keys(this.opts.stores) as ExtensionStore[])
    return {
      connected: live.length > 0,
      known: this.isKnown,
      folder: this.opts.folder,
      ...(stores && { stores, installed: stores.filter((store) => this.opts.appOf?.(store)) }),
      ...(browser ? { browser } : {}),
      profiles: this.book.list().map((row) => ({
        id: row.id,
        label: this.book.label(row),
        ...(row.name && { name: row.name }),
        ...(row.browser && { browser: row.browser }),
        ...(!row.extId && { needsUpdate: true as const }),
        ...(row.pickedAt && { pickedAt: row.pickedAt }),
        ...(this.seats.line(row.id).connection?.saysVersion === false && { outdated: true as const }),
        connected: live.includes(row.id)
      })),
      turnedAway: this.seats.turnedAway()
    }
  }

  public link(profileId: string): ProfileLink {
    return this.seats.line(profileId)
  }

  public rename(profileId: string, name: string): boolean {
    const saved = this.book.rename(profileId, name)
    if (saved) this.changed()
    return saved
  }

  public async ownNames(): Promise<Record<string, string>> {
    const rows = this.book.list()
    return rows.length > 1 ? ((await this.opts.ownNamesOf?.(rows)) ?? {}) : {}
  }

  public picked(profileId: string): void {
    this.book.picked(profileId, Date.now())
    this.changed()
  }

  public forget(profileId: string): void {
    if (this.seats.live().includes(profileId)) return
    this.book.forget(profileId)
    this.changed()
  }

  public storePage(store: ExtensionStore): string | undefined {
    return this.opts.stores?.[store]
  }

  public storeApp(store: ExtensionStore): string | undefined {
    return store === 'edge' || this.status().connected ? this.opts.appOf?.(store) : undefined
  }

  public known(): boolean {
    return this.isKnown
  }

  public onStatus(cb: (status: ChromeExtensionStatus) => void): () => void {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }

  public setEnabled(on: boolean): void {
    this.enabled = on
    if (!on) this.seats.close()
  }

  public async stop(): Promise<void> {
    for (const connection of this.open) connection.close()
    this.seats.close()
    const server = this.server
    this.server = undefined
    if (!server) return
    await new Promise<void>((resolve) => server.close(() => resolve()))
    if (!this.windows()) rmSync(this.channel, { force: true })
  }

  private windows(): boolean {
    return this.platform === 'win32'
  }

  private writeHello(): void {
    this.token = randomBytes(32).toString('hex')
    mkdirSync(hostDir(this.opts.userData), { recursive: true })
    writeFileSync(helloFile(this.opts.userData), frame({ t: 'host', token: this.token }), { mode: 0o600 })
  }

  private accept(socket: net.Socket): void {
    if (!this.enabled) return void socket.destroy()
    let proven = !this.windows()
    const timer = proven ? undefined : setTimeout(() => connection.close(), TOKEN_MS)
    const connection = new HostConnection(
      socket,
      (msg) => {
        if (proven) return this.handle(connection, msg)
        clearTimeout(timer)
        proven = this.tokenHolds(msg)
        if (proven) return this.greet(connection)
        log.warn('refused a host connection: wrong token')
        connection.close()
      },
      () => {
        clearTimeout(timer)
        this.open.delete(connection)
        this.seats.left(connection)
      }
    )
    this.open.add(connection)
    if (proven) this.greet(connection)
  }

  private greet(connection: HostConnection): void {
    this.seats.greet(connection)
    if (this.isKnown) return
    this.isKnown = true
    writeFileSync(this.knownFile, '')
  }

  private tokenHolds(msg: Record<string, unknown>): boolean {
    const token = msg.t === 'host' ? msg.token : undefined
    if (typeof token !== 'string') return false
    const want = Buffer.from(this.token)
    const got = Buffer.from(token)
    return want.length === got.length && timingSafeEqual(want, got)
  }

  private handle(connection: HostConnection, msg: Record<string, unknown>): void {
    if (msg.t === 'res') return connection.answered(msg)
    if (msg.t === 'hello') {
      const browser = EXTENSION_BROWSERS.find((b) => b === msg.browser)
      connection.saysVersion = typeof msg.version === 'string'
      const extId = typeof msg.profileId === 'string' && msg.profileId.length <= MAX_ID ? msg.profileId : undefined
      return this.seats.hello(connection, { ...(browser && { browser }), ...(extId && { extId }) })
    }
    const id = this.seats.idOf(connection)
    if (id === undefined) return
    const line = this.seats.line(id)
    if (msg.t === 'event') line.event({ kind: 'cdp', tabId: msg.tabId as number, method: msg.method as string, params: msg.params })
    if (msg.t === 'detached') line.event({ kind: 'detached', tabId: msg.tabId as number })
  }

  private changed(): void {
    this.seats.tellNames()
    const status = this.status()
    log.info(`extension: ${status.profiles.filter((p) => p.connected).length} connected`)
    for (const cb of this.statusListeners) cb(status)
  }
}

function profileFile(path: string): ConstructorParameters<typeof ProfileBook>[0] {
  return {
    read: () => {
      try {
        const rows = JSON.parse(readFileSync(path, 'utf8')) as ProfileRecord[]
        return Array.isArray(rows) ? rows : []
      } catch {
        return []
      }
    },
    write: (rows) => atomicWriteSync(path, JSON.stringify(rows))
  }
}
