// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, EngineAuth, ProviderStatus } from '@shared/protocol'
import { externalEngines, limitFeed, type AccountIdentity, type EngineAccount, type ExternalEnginePort, type Ports } from '../ports'
import { AccountWatcher } from '../session/plan/account-watcher'
import type { NearLimitMonitor } from '../session/plan/near-limit-monitor'
import type { PlanUsageReader } from '../session/plan/plan-usage-reader'
import type { ClaudeReadings } from './near-limit-wiring'

export interface KeyAccounts {
  onChanged(listener: (providers: ProviderStatus[]) => void): void
}

type EngineHandles = Pick<Ports, 'codexEngine' | 'antigravityEngine'>

const SIGNED_IN: ReadonlySet<EngineAuth['state']> = new Set(['ready', 'rejected'])

export function identityOf(auth: EngineAuth): AccountIdentity | undefined {
  if (auth.state === 'signed-out') return { signedIn: false }
  if (!SIGNED_IN.has(auth.state) || auth.account === undefined) return undefined
  if (auth.account === 'google') return auth.email ? { signedIn: true, id: `google:${auth.email}` } : { signedIn: true }
  return { signedIn: true, id: `${auth.account}:${auth.email ?? auth.plan ?? ''}` }
}

const externalAccount = (ports: EngineHandles, e: ExternalEnginePort): EngineAccount => ({
  engine: e.engine,
  onIdentity: (listener) => e.onAuthChanged((auth) => listener(identityOf(auth))),
  forget: () => limitFeed(ports, e.engine)?.forget(),
  readUsage: () => void limitFeed(ports, e.engine)?.limits()
})

export function claudeEngineAccount(
  signIn: { onIdentity(listener: (signedIn: boolean, email?: string) => void): () => void },
  saved: () => { email?: string } | undefined,
  forget: () => void
): EngineAccount {
  const identity = (signedIn: boolean, email?: string): AccountIdentity => (signedIn ? { signedIn, id: email } : { signedIn })
  return {
    engine: 'claude',
    saved: () => {
      const s = saved()
      return s && identity(true, s.email)
    },
    onIdentity: (listener) => signIn.onIdentity((signedIn, email) => listener(identity(signedIn, email))),
    forget
  }
}

export function wireAccounts(ports: EngineHandles & { providers: KeyAccounts }, claude: EngineAccount, warnings: Pick<NearLimitMonitor, 'onReadings'>, emit: (e: AgentEvent) => void): void {
  ports.providers.onChanged((providers) => emit({ type: 'providers.changed', providers }))
  const watcher = new AccountWatcher(warnings, emit)
  watcher.watch(claude)
  for (const e of externalEngines(ports)) watcher.watch(externalAccount(ports, e))
}

export function showFirstClaudeReading(claude: ClaudeReadings, shown: Pick<PlanUsageReader, 'saved' | 'remember'>, emit: (e: AgentEvent) => void): void {
  claude.onFreshReading((usage) => {
    if (shown.saved()) return
    shown.remember(usage)
    emit({ type: 'plan.usage', usage })
  })
}
