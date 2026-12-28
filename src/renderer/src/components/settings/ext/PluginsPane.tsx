// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { AgentEngine, PluginOffer, PluginView } from '@shared/protocol'
import { useT } from '../../../i18n'
import { useStore } from '../../../store'
import { rosterOf } from '../../../store/slices/plugins'
import { PluginList } from '../../plugins/PluginList'
import { PluginPicker } from '../../plugins/PluginPicker'
import { type PluginAsk, PluginSheet, installAsk, trustAsk, uninstallAsk } from '../../plugins/PluginSheet'
import { reasonOf, usePluginRead, usePluginRoster } from '../../plugins/usePluginRoster'
import { useEscape } from '../../lib/overlay/escape'
import { ExtFrame, tabCount, useExtEngine, type ExtPaneProps } from './ExtFrame'
import type { EngineTab } from './EngineTabs'

const ENGINES: readonly AgentEngine[] = ['claude', 'codex', 'antigravity']

function EnginePlugins({ engine, projectId, scoped }: { engine: AgentEngine; projectId: string; scoped: boolean }) {
  const openMcp = useStore((s) => s.openMcp)
  const setFocus = useStore((s) => s.setPluginsFocus)
  const state = usePluginRoster(engine, projectId)
  const [mode, setMode] = useState<'list' | 'pick'>('list')
  const [ask, setAsk] = useState<PluginAsk | null>(null)
  const [failures, setFailures] = useState<Record<string, string>>({})
  const [installing, setInstalling] = useState<string | null>(null)

  useEscape(mode === 'pick' && !ask, () => setMode('list'), true)

  const confirm = (next: PluginAsk): void => setAsk({ ...next, run: () => (setAsk(null), next.run()) })

  const install = (o: PluginOffer, from: string): void =>
    confirm(
      installAsk(engine, o, () => {
        setInstalling(o.id)
        setFailures(({ [o.id]: _, ...rest }) => rest)
        state
          .install(o)
          .then(
            () => (setFocus(o.id), setMode('list')),
            (e: unknown) => setFailures((f) => ({ ...f, [o.id]: reasonOf(e) }))
          )
          .finally(() => setInstalling(null))
      }, from)
    )

  const openServer =
    engine !== 'antigravity'
      ? (p: PluginView, server: string): void => {
          openMcp({ mode: 'roster', focus: engine === 'claude' ? `plugin:${p.name}:${server}` : server })
          useStore.getState().setSettingsEngine(engine)
        }
      : undefined

  return (
    <>
      {mode === 'pick' ? (
        <PluginPicker engine={engine} projectId={projectId} failures={failures} installing={installing} onBack={() => setMode('list')} onInstall={install} />
      ) : (
        <PluginList
          engine={engine}
          state={state}
          scoped={scoped}
          onInstall={() => setMode('pick')}
          onUninstall={(p) => confirm(uninstallAsk(p, () => state.uninstall(p)))}
          onTrust={(p) => confirm(trustAsk(p, () => state.trust(p)))}
          onOpenServer={openServer}
        />
      )}
      {ask && <PluginSheet ask={ask} onCancel={() => setAsk(null)} />}
    </>
  )
}

function useCount(engine: AgentEngine, projectId: string | undefined): number | null | undefined {
  const got = usePluginRead(engine, projectId, false)
  if (got && 'failed' in got) return null
  return rosterOf(got)?.marketplaces.reduce((n, m) => n + m.plugins.length, 0)
}

export function PluginsPane({ scope, project, active }: ExtPaneProps) {
  const t = useT()
  const current = useExtEngine()
  const pid = project?.id
  const counts = [useCount('claude', pid), useCount('codex', pid), useCount('antigravity', pid)]
  const tabs: EngineTab[] = ENGINES.map((engine, i) => (pid ? { engine, count: tabCount(counts[i], engine, current) } : { engine, count: 'none', why: t('settings.plugins.noProject') }))
  return (
    <ExtFrame tabs={tabs}>
      {(engine) => active && pid && <EnginePlugins key={`${engine}:${pid}`} engine={engine} projectId={pid} scoped={scope === 'project'} />}
    </ExtFrame>
  )
}
