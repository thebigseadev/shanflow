// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CodexSignInOutcome, CodexSignInStart, CodexSignInStep, EngineAuth } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { EngineFeed, ServerAccess } from './m3-seams'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { LoginAccountParams } from './server/protocol/v2/LoginAccountParams'
import { REDACTED } from './server/remote-wire'
import { METHOD_NOT_FOUND, RpcError } from './server/rpc'

const log = logger('codex/sign-in')

interface Pending {
  loginId: string | null
  cancelled: boolean
  settle(outcome: CodexSignInOutcome): void
  ended: Promise<CodexSignInOutcome>
}

const PARAMS: Record<CodexSignInStart['way'], (s: CodexSignInStart) => LoginAccountParams> = {
  chatgpt: () => ({ type: 'chatgpt' }),
  device: () => ({ type: 'chatgptDeviceCode' }),
  apiKey: (s) => ({ type: 'apiKey', apiKey: s.way === 'apiKey' ? s.key : '' })
}

const keyless = (text: string, s: CodexSignInStart): string => (s.way === 'apiKey' && s.key ? text.split(s.key).join(REDACTED) : text)

export class CodexAccountSignIn implements EngineFeed {
  private pending: Pending | undefined
  private last: Promise<CodexSignInOutcome> = Promise.resolve({ ok: false, cancelled: true })

  public constructor(
    private readonly access: ServerAccess,
    private readonly changed: () => Promise<EngineAuth>
  ) {}

  public async signOut(): Promise<boolean> {
    try {
      const { rpc } = await this.access.ensure()
      await rpc.request('account/logout', undefined)
    } catch (err) {
      log.warn(`sign out failed: ${err instanceof Error ? err.message : String(err)}`)
    }
    const out = (await this.changed()).state === 'signed-out'
    log.info(`sign out: ${out ? 'signed out' : 'still signed in'}`)
    return out
  }

  public async start(start: CodexSignInStart): Promise<CodexSignInStep> {
    const pending = this.begin()
    try {
      const { rpc } = await this.access.ensure()
      const res = await rpc.request('account/login/start', PARAMS[start.way](start))
      if (pending.cancelled) {
        if ('loginId' in res) void rpc.request('account/login/cancel', { loginId: res.loginId }).catch(() => undefined)
        return { at: 'waiting' }
      }
      if (res.type === 'chatgpt') {
        pending.loginId = res.loginId
        return { at: 'browser', url: res.authUrl }
      }
      if (res.type === 'chatgptDeviceCode') {
        pending.loginId = res.loginId
        return { at: 'code', url: res.verificationUrl, code: res.userCode }
      }
      return { at: 'waiting' }
    } catch (err) {
      const message = keyless(err instanceof Error ? err.message : String(err), start)
      pending.settle({ ok: false, message })
      if (err instanceof RpcError && err.code === METHOD_NOT_FOUND) return { at: 'unavailable' }
      log.warn(`sign-in didn't start: ${err instanceof RpcError ? `error ${err.code}` : err instanceof Error ? err.name : 'unknown'}`)
      return { at: 'failed', message }
    }
  }

  public waiting(): boolean {
    return this.pending !== undefined
  }

  public ended(): Promise<CodexSignInOutcome> {
    return this.last
  }

  public async cancel(): Promise<void> {
    const pending = this.pending
    if (!pending) return
    pending.cancelled = true
    if (pending.loginId === null) return pending.settle({ ok: false, cancelled: true })
    await this.access.current()?.rpc.request('account/login/cancel', { loginId: pending.loginId }).catch(() => undefined)
    pending.settle({ ok: false, cancelled: true })
  }

  public observe(n: ServerNotification): void {
    if (n.method !== 'account/login/completed') return
    const pending = this.pending
    if (!pending || n.params.loginId !== pending.loginId) return
    if (n.params.success) {
      pending.settle({ ok: true })
      void this.changed()
    } else pending.settle(pending.cancelled ? { ok: false, cancelled: true } : { ok: false, message: n.params.error ?? 'Login was not completed' })
  }

  public serverExited(): void {
    this.pending?.settle({ ok: false, message: 'Codex stopped before the sign-in finished' })
  }

  private begin(): Pending {
    this.pending?.settle({ ok: false, cancelled: true })
    let settle: (o: CodexSignInOutcome) => void = () => undefined
    const ended = new Promise<CodexSignInOutcome>((resolve) => (settle = resolve))
    const pending: Pending = {
      loginId: null,
      cancelled: false,
      ended,
      settle: (o) => {
        if (this.pending === pending) this.pending = undefined
        settle(o)
      }
    }
    this.pending = pending
    this.last = ended
    return pending
  }
}
