// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { AUTO_COMPACT_DEFAULT_AT, type ModelId, type Project, type ThinkingMode } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { claudeKeySaved, claudeSignedOut } from '../../store/sign-in-state'
import { trace } from '../lib/trace'
import { engineModels } from '../composer/engine-models'
import { listedModel } from '../lib/model-label'
import { EFFORT_OPTIONS } from './options'
import { CEILING_STOPS, fmtCeiling } from './ceiling'
import { CascadeSelect, SetGroup, SettingRow } from './controls'
import { Button, Select, Switch } from '../controls'
import { ClaudeTools } from './ClaudeTools'
import { EngineHead, useClaudeAccount } from './EngineStatus'
import { OutputStyleRow } from './OutputStyleRow'
import { FactDot } from '../lib/FactDot'
import { Row } from './CodexRows'
import { KeepConversationsRow } from './KeepConversationsRow'

const log = trace('settings')

function write<T>(key: string, value: T, apply: (v: T) => void): void {
  log('write', { scope: 'app', key, value })
  apply(value)
}

function AccountRow() {
  const claude = useStore((s) => s.account.claude)
  const onKey = useStore(claudeKeySaved)
  const keyEnd = useStore((s) => s.providers.find((p) => p.id === 'claude')?.keyEnd)
  const signedOut = useStore(claudeSignedOut)
  const openSignIn = useStore((s) => s.openSignIn)
  const openKeyForm = useStore((s) => s.openKeyForm)
  const t = useT()
  if (signedOut && !onKey)
    return (
      <SettingRow label={t('settings.account.label')} teach={t('settings.claude.account.signInTeach')}>
        <Button small onClick={() => openSignIn('settings')}>
          {t('settings.account.signIn')}
        </Button>
      </SettingRow>
    )
  const change = onKey ? () => openSignIn('settings', { engine: 'claude', toPlan: true }) : () => openKeyForm('settings')
  return (
    <Row
      label={t('settings.account.label')}
      teach={onKey ? undefined : t('settings.claude.account.teach')}
      under={
        <button type="button" className="si-link" onClick={change}>
          {t(onKey ? 'settings.key.toPlan' : 'settings.key.toKey')}
        </button>
      }
      ctl={
        <>
          {onKey ? keyEnd && <span className="prov-state key-end">{`…${keyEnd}`}</span> : <span className="prov-state">{claude?.email ?? '—'}</span>}
          {onKey && (
            <Button small onClick={() => openKeyForm('settings')}>
              {t('settings.key.replace')}
            </Button>
          )}
          <Button small onClick={() => openSignIn('settings', { engine: 'claude', signOut: true })}>
            {t('settings.account.signOut')}
          </Button>
        </>
      }
    />
  )
}

function VersionRow() {
  const version = useStore((s) => s.account.claude?.version)
  const t = useT()
  return (
    <SettingRow label={t('settings.version.label')} teach={t('settings.claude.version.teach')}>
      <span className="prov-state">
        {t('settings.claude.version.bundled')}
        {version && (
          <>
            <FactDot />
            {version}
          </>
        )}
      </span>
    </SettingRow>
  )
}

function NewSessionRows() {
  const model = useStore((s) => s.model)
  const setModel = useStore((s) => s.setModel)
  const thinking = useStore((s) => s.thinking)
  const setThinking = useStore((s) => s.setThinking)
  const supportedModels = useStore((s) => s.supportedModels)
  const t = useT()
  return (
    <SetGroup label={t('settings.newSessions.group')}>
      <SettingRow label={t('settings.start.model')} teach={t('settings.newSessions.modelTeach', { engine: 'Claude' })}>
        <Select
          className="cascade-pick"
          value={listedModel(model, supportedModels)}
          ariaLabel={t('settings.newSessions.modelAria')}
          options={engineModels(supportedModels, 'claude').map((m) => ({ value: m.value, label: m.displayName }))}
          onChange={(v) => write('model', v as ModelId, setModel)}
        />
      </SettingRow>
      <SettingRow label={t('settings.start.effort')} teach={t('settings.claude.effortTeach')}>
        <Select
          className="cascade-pick"
          value={thinking}
          ariaLabel={t('settings.newSessions.effortAria')}
          options={EFFORT_OPTIONS}
          onChange={(v) => write('thinking', v as ThinkingMode, setThinking)}
        />
      </SettingRow>
      <OutputStyleRow />
    </SetGroup>
  )
}

function CompactionRows() {
  const autoCompactCeiling = useStore((s) => s.autoCompactCeiling)
  const setAutoCompactCeiling = useStore((s) => s.setAutoCompactCeiling)
  const autoCompactIdle = useStore((s) => s.autoCompactIdle)
  const setAutoCompactIdle = useStore((s) => s.setAutoCompactIdle)
  const autoCompactBackground = useStore((s) => s.autoCompactBackground)
  const setAutoCompactBackground = useStore((s) => s.setAutoCompactBackground)
  const t = useT()
  return (
    <SetGroup label={t('settings.compact.group')}>
      <SettingRow label={t('settings.compact.label')} teach={t('settings.start.compactTeach')}>
        <CascadeSelect
          ariaLabel={t('settings.compact.label')}
          value={autoCompactCeiling ? String(autoCompactCeiling) : ''}
          inheritLabel={t('settings.defaultOf', { value: `~${fmtCeiling(AUTO_COMPACT_DEFAULT_AT)}` })}
          options={CEILING_STOPS.map((n) => ({ value: String(n), label: fmtCeiling(n) }))}
          onChange={(v) => write('autoCompactCeiling', v ? Number(v) : 0, setAutoCompactCeiling)}
        />
      </SettingRow>
      <SettingRow
        label={t('settings.start.idle')}
        teach={t('settings.claude.idleTeach')}
        consq={t('settings.claude.idleConsq')}
      >
        <Switch
          ariaLabel={t('settings.start.idle')}
          on={autoCompactIdle}
          onChange={(v) => write('autoCompactIdle', v, setAutoCompactIdle)}
        />
      </SettingRow>
      <SettingRow
        label={t('settings.claude.background')}
        teach={t('settings.claude.backgroundTeach')}
        consq={t('settings.claude.backgroundConsq')}
      >
        <Switch
          ariaLabel={t('settings.claude.background')}
          on={autoCompactBackground}
          onChange={(v) => write('autoCompactBackground', v, setAutoCompactBackground)}
        />
      </SettingRow>
    </SetGroup>
  )
}

export function ClaudePanel({ active }: { project?: Project | undefined; active: boolean }) {
  const t = useT()
  useClaudeAccount(active)
  const recheckClaudeModels = useStore((s) => s.recheckClaudeModels)
  useEffect(() => {
    if (active) void recheckClaudeModels()
  }, [active, recheckClaudeModels])
  return (
    <>
      <EngineHead engine="claude" />
      <AccountRow />
      <VersionRow />
      <KeepConversationsRow active={active} />
      <NewSessionRows />
      <CompactionRows />
      <SetGroup label={t('settings.tab.tools')}>
        <ClaudeTools />
      </SetGroup>
    </>
  )
}
