// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useShallow } from 'zustand/react/shallow'
import { enginesMixed } from '@shared/codex'
import { ENGINE_IDS, ENGINE_NAME, isExternalEngine } from '@shared/engines'
import type { AgentEngine, UsageEngine } from '@shared/protocol'
import { useStore } from '../../store'
import { lastKnownAuth } from '../../store/engine-ready'
import type { State } from '../../store/types'
import { ENGINE_MARK } from '../icons'
import { useT } from '../../i18n'

const segEngines = (s: State): AgentEngine[] =>
  ENGINE_IDS.filter((e) => !isExternalEngine(e) || lastKnownAuth(s)[e]?.state === 'ready' || !!s.usageStats?.engines.includes(e) || s.usageFilters.engine === e)

export function useEngineFilter(): { current: UsageEngine; shown: boolean } {
  const picked = useStore((s) => s.usageFilters.engine)
  const signedIn = useStore((s) => enginesMixed(lastKnownAuth(s)))
  const withData = useStore((s) => (s.usageStats?.engines.length ?? 0) > 1)
  return { current: picked ?? 'claude', shown: signedIn || withData || (picked !== undefined && picked !== 'all') }
}

export function RowMark({ engine }: { engine: AgentEngine }): React.JSX.Element {
  const Mark = ENGINE_MARK[engine]
  return <Mark className="eng-ic row-mk" role="img" aria-label={ENGINE_NAME[engine]} />
}

export function EngineFootnote({ engines }: { engines: readonly AgentEngine[] }): React.JSX.Element | null {
  const t = useT()
  const late = engines.filter((e) => e !== 'claude')
  if (late.length === 0) return null
  return <p className="ins-footnote">{t('schedules.insights.footnote', { engines: t.list(late.map((e) => ENGINE_NAME[e])) })}</p>
}

export function EngineSeg({ current, onPick }: { current: UsageEngine; onPick: (engine: UsageEngine) => void }): React.JSX.Element {
  const option = (e: UsageEngine, label: React.ReactNode): React.JSX.Element => (
    <button key={e} role="radio" className={e === current ? 'on' : ''} aria-checked={e === current} onClick={() => onPick(e)}>
      {label}
    </button>
  )
  const t = useT()
  const engines = useStore(useShallow(segEngines))
  return (
    <div className="seg eng-seg" role="radiogroup" aria-label={t('schedules.insights.engine')}>
      {option('all', t('schedules.insights.all'))}
      {engines.map((e) => {
        const Mark = ENGINE_MARK[e]
        return option(
          e,
          <>
            <Mark className="eng-ic" aria-hidden="true" />
            {ENGINE_NAME[e]}
          </>
        )
      })}
    </div>
  )
}
