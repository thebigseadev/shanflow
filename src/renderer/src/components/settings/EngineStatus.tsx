// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { AgentEngine, ClaudeAccount, ClaudeAuthWithoutConnectors, EngineAuth, EngineState, ExternalEngine } from '@shared/protocol'
import { ENGINE_NAME, isExternalEngine } from '@shared/engines'
import { engineStateWord } from '../engines/engine-words'
import { getT, useT } from '../../i18n'
import { useStore } from '../../store'
import { claudeKeyRefused, claudeKeySaved, claudeSignedOut } from '../../store/sign-in-state'
import { ENGINE_MARK } from '../icons/engine'
import { planShort } from '../engines/pay-line'

const PLAN_WORD: Record<string, string> = {
  pro: 'Claude Pro',
  max: 'Claude Max',
  team: 'Claude Team',
  enterprise: 'Claude Enterprise'
}

const AUTH_WORD: Partial<Record<ClaudeAuthWithoutConnectors, string>> = {
  'api-key': 'Console',
  bedrock: 'Amazon Bedrock',
  vertex: 'Google Vertex'
}

export function claudePlanLabel(c?: ClaudeAccount): string | undefined {
  const plan = c?.planName ?? (c?.plan && PLAN_WORD[c.plan.toLowerCase()])
  return plan || (c?.auth && AUTH_WORD[c.auth])
}

export const claudePlanShort = (c?: ClaudeAccount): string | undefined => claudePlanLabel(c)?.replace(/^Claude /, '')

export const codexWarns = (state: EngineState | undefined): boolean => state === 'signed-out' || state === 'rejected'

export const codexStateWord = (state: EngineState): string => engineStateWord('codex', state)

function externalStatus(engine: ExternalEngine, auth: EngineAuth | undefined): { label?: string; warn: boolean } {
  const state = auth?.state ?? 'unknown'
  const label = state === 'ready' ? (planShort(auth) ?? getT()('settings.account.ready')) : engineStateWord(engine, state)
  return { label, warn: codexWarns(state) }
}

export function useEngineStatus(engine: AgentEngine): { label?: string | undefined; warn: boolean; why?: string } {
  const signedOut = useStore(claudeSignedOut)
  const onKey = useStore(claudeKeySaved)
  const refused = useStore(claudeKeyRefused)
  const claude = useStore((s) => s.account.claude)
  const auth = useStore((s) => (isExternalEngine(engine) ? s.engineAuth[engine] : undefined))
  const t = useT()
  if (isExternalEngine(engine)) return externalStatus(engine, auth)
  if (refused) return { label: t('settings.key.turnedDown'), warn: true, why: t('settings.key.refused') }
  if (onKey) return { label: t('settings.account.apiKey'), warn: false }
  return signedOut ? { label: t('settings.account.signedOut'), warn: true } : { label: claudePlanLabel(claude), warn: false }
}

export function useClaudeAccount(active: boolean): void {
  const refreshAccount = useStore((s) => s.refreshAccount)
  const supportedModels = useStore((s) => s.supportedModels)
  useEffect(() => {
    if (active) void refreshAccount()
  }, [active, refreshAccount, supportedModels])
}

export function EngStatus({ engine }: { engine: AgentEngine }) {
  const { label, warn } = useEngineStatus(engine)
  return (
    <span className="eng-st">
      {warn && <span className="nav-warn" />}
      {label}
    </span>
  )
}

export function EngineHead({ engine }: { engine: AgentEngine }) {
  const Mark = ENGINE_MARK[engine]
  return (
    <div className="eng-head">
      <Mark aria-hidden />
      <b>{ENGINE_NAME[engine]}</b>
      <EngStatus engine={engine} />
    </div>
  )
}
