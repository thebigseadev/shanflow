// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth, EngineRecheck, EngineState } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { AccountObserver } from './account'
import type { CodexAvailability, DownloadState } from './availability'
import { CodexUnavailableError } from './errors'
import type { AccountRead, AuthCheckDeps, AuthMonitor } from './m3-seams'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { CodexServerHandle } from './server/supervisor'

type CheckPlan = 'snapshot' | 'reread' | 'rebind' | 'restart'

const PLANS: Record<'read' | 'restart', Record<EngineState, CheckPlan>> = {
  read: {
    'ready': 'snapshot',
    'unknown': 'reread',
    'signed-out': 'reread',
    'rejected': 'reread',
    'missing': 'rebind',
    'unsupported': 'rebind',
    'cant-start': 'rebind'
  },
  restart: {
    'ready': 'restart',
    'unknown': 'reread',
    'signed-out': 'reread',
    'rejected': 'restart',
    'missing': 'rebind',
    'unsupported': 'rebind',
    'cant-start': 'rebind'
  }
}

const log = logger('codex/auth-check')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class CodexAuthCheck implements AuthMonitor, AccountObserver {
  private firstCheck: Promise<EngineAuth> | undefined
  private rereading: Promise<EngineAuth> | undefined
  private restarting: Promise<EngineAuth> | undefined
  private generation = 0
  private listedGeneration: number | undefined
  private listedAccount: string | undefined
  private binaryEpoch = 0
  private launchedEpoch = 0
  private launchedLogin: string | undefined
  private shutDownOnly = false

  public constructor(
    private readonly deps: AuthCheckDeps,
    private readonly availability: CodexAvailability
  ) {}

  public snapshot(): EngineAuth {
    return this.availability.snapshot()
  }

  public onChange(listener: (auth: EngineAuth) => void): () => void {
    return this.availability.onChange(listener)
  }

  public check(recheck: EngineRecheck | undefined): Promise<EngineAuth> {
    if (recheck === undefined || recheck === 'first-run') return this.availability.checked() ? Promise.resolve(this.snapshot()) : this.first()
    if (recheck === 'read' && !this.deps.current()) return this.signedInElsewhere() ? this.first() : Promise.resolve(this.snapshot())
    switch (PLANS[recheck][this.snapshot().state]) {
      case 'snapshot':
        return this.loginChanged() ? this.shutDown() : Promise.resolve(this.snapshot())
      case 'reread':
        return this.deps.current() && this.signedInElsewhere() ? this.respawnForNewLogin() : this.reread()
      case 'rebind':
        return this.rebind()
      case 'restart':
        this.shutDownOnly = false
        return this.restart()
    }
  }

  public async binaryChanged(): Promise<EngineAuth> {
    const epoch = ++this.binaryEpoch
    await (this.deps.current() ? this.restart() : this.rebind())
    await this.restarting
    if (this.launchedEpoch >= epoch) return this.snapshot()
    return this.deps.current() ? this.restart() : this.rebind()
  }

  public launchBinary(): string | undefined {
    this.launchedEpoch = this.binaryEpoch
    this.launchedLogin = this.deps.loginStamp()
    return this.deps.binarySetting()
  }

  public serverReady(handle: CodexServerHandle): void {
    this.generation = handle.generation
    this.availability.binaryReady(handle)
  }

  public serverFailed(err: unknown): void {
    if (err instanceof CodexUnavailableError) this.availability.unavailable(err)
    else log.warn(`codex availability check failed: ${errorText(err)}`)
  }

  public catalogListed(count: number): void {
    this.listedGeneration = this.deps.current()?.generation
    this.availability.catalog(count)
  }

  public accountRead(read: AccountRead, generation: number): void {
    this.availability.account(read, generation)
  }

  public rejected(): void {
    this.availability.rejected(this.deps.current()?.generation ?? this.generation)
  }

  public loginReplaced(): void {
    if (this.deps.current()) this.launchedLogin = this.deps.loginStamp()
    this.availability.loginReplaced()
  }

  public download(state: DownloadState): void {
    this.availability.download(state)
  }

  public settled(): void {
    if (this.snapshot().restartPending && !this.restarting && this.deps.idle()) void this.recycleNow()
  }

  public observe(n: ServerNotification, _generation: number): void {
    if (n.method === 'account/updated') this.availability.plan(n.params.planType)
  }

  public serverExited(generation: number): void {
    if (generation !== this.generation) return
    this.availability.restartPending(false)
    this.shutDownOnly = false
  }

  private loginChanged(): boolean {
    if (!this.deps.current() || !this.loginMadeElsewhere()) return false
    log.info('codex login file changed since the server started: shutting it down at idle')
    return true
  }

  private signedInElsewhere(): boolean {
    const { state } = this.snapshot()
    return (state === 'signed-out' || state === 'rejected') && this.loginMadeElsewhere()
  }

  private loginMadeElsewhere(): boolean {
    return !this.deps.signingIn() && this.deps.loginStamp() !== this.launchedLogin
  }

  private async respawnForNewLogin(): Promise<EngineAuth> {
    await this.shutDown()
    return this.deps.current() ? this.snapshot() : this.first()
  }

  private shutDown(): Promise<EngineAuth> {
    if (this.restarting) return this.restarting
    this.shutDownOnly = true
    return this.restart()
  }

  private first(): Promise<EngineAuth> {
    this.firstCheck ??= this.refresh().finally(() => (this.firstCheck = undefined))
    return this.firstCheck
  }

  public reread(): Promise<EngineAuth> {
    const handle = this.deps.current()
    if (!handle) return this.first()
    this.rereading ??= this.verify(handle).finally(() => (this.rereading = undefined))
    return this.rereading
  }

  private rebind(): Promise<EngineAuth> {
    this.deps.resetCooldown()
    return this.first()
  }

  private restart(): Promise<EngineAuth> {
    if (this.restarting) return this.restarting
    if (this.deps.idle()) return this.recycleNow()
    this.availability.restartPending(true)
    return Promise.resolve(this.snapshot())
  }

  private recycleNow(): Promise<EngineAuth> {
    this.restarting ??= this.recycleAndCheck().finally(() => (this.restarting = undefined))
    return this.restarting
  }

  private async recycleAndCheck(): Promise<EngineAuth> {
    const respawn = !this.shutDownOnly
    this.shutDownOnly = false
    this.availability.restartPending(false)
    await this.deps.recycle().catch((err: unknown) => log.warn(`codex app-server recycle failed: ${errorText(err)}`))
    return respawn ? this.refresh() : this.snapshot()
  }

  private async refresh(): Promise<EngineAuth> {
    try {
      const handle = await this.deps.ensure()
      this.serverReady(handle)
      return await this.verify(handle)
    } catch (err) {
      this.serverFailed(err)
      return this.snapshot()
    }
  }

  private async verify(handle: CodexServerHandle): Promise<EngineAuth> {
    try {
      const read = await this.deps.readAccount(handle)
      this.availability.account(read, handle.generation)
      const account = read.kind === 'signed-in' ? read.account : read.kind
      const sameAccount = (this.listedAccount ?? account) === account
      this.listedAccount = account
      if (this.listedGeneration === handle.generation && sameAccount) return this.snapshot()
      const count = await this.deps.relistCatalog(handle)
      this.listedGeneration = handle.generation
      this.availability.catalog(count)
    } catch (err) {
      log.warn(`codex account or catalog check failed: ${errorText(err)}`)
    }
    return this.snapshot()
  }
}
