// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { ChevronUp, Clock, Close, ENGINE_MARK } from '../icons'
import { trace } from '../lib/trace'
import { hoverFuse } from '../plan/peekHover'
import { byGroup, lineMeters, rowTitle, type LimitRow } from './limit-rows'
import { useUsageEngines, type UsageEngine } from './usage-engines'
import { EngineLimit, LimitLine, OwnLimit, ReachedNote } from './usage-meters'
import { useT, getT } from '../../i18n'

const log = trace('app')

type View = 'line' | 'full' | 'hidden'
const VIEW_KEY = 'planUsageView'
const loadView = (): View => {
  const v = localStorage.getItem(VIEW_KEY)
  return v === 'full' || v === 'hidden' ? v : 'line'
}

interface Swap {
  from: AgentEngine
  to: AgentEngine
}

let opener: ((to: AgentEngine) => boolean) | null = null
export const openPlanBox = (to: AgentEngine): boolean => opener?.(to) ?? false

const hotNames = (engines: UsageEngine[], multi: boolean, onLine: LimitRow[] = []): string[] =>
  engines.flatMap((e) =>
    e.rows
      .filter((r) => r.hot && !onLine.includes(r))
      .map((r) => {
        const hot = getT()('chrome.usage.hotAt', { label: rowTitle(r), pct: r.pct })
        return multi ? `${ENGINE_NAME[e.engine]} · ${hot}` : hot
      })
  )

export function EngineUsageBox(): React.JSX.Element | null {
  const [view, setView] = useState<View>(loadView)
  const [swap, setSwap] = useState<Swap | null>(null)
  const { engines, selected, multi } = useUsageEngines(view === 'full')
  const t = useT()
  const show = (next: View): void => {
    log('plan-usage', { view: next })
    localStorage.setItem(VIEW_KEY, next)
    setView(next)
    setSwap(null)
  }
  useEffect(() => {
    opener = (to) => {
      if (!engines.some((e) => e.engine === to)) return false
      show('full')
      if (to !== selected) setSwap({ from: selected, to })
      return true
    }
    return () => {
      opener = null
    }
  })
  const swapped = view === 'full' && swap?.from === selected ? engines.find((e) => e.engine === swap.to) : undefined
  const shown = swapped ?? engines.find((e) => e.engine === selected)
  if (!shown) return null
  const caption = multi ? t('chrome.usage.engineUsage', { engine: ENGINE_NAME[shown.engine] }) : t('chrome.usage.planUsage')

  const line = lineMeters(shown.rows)
  const folded = hotNames(engines, multi, line)[0]
  const row = <LimitLine meters={line} note={shown.note} engine={shown.engine} named={multi} age={shown.age} />

  if (view === 'hidden') {
    return (
      <UsagePull caption={caption} why={shown.note?.join(' · ') ?? hotNames(engines, multi)[0]} folded={folded} onShow={show}>
        {row}
      </UsagePull>
    )
  }

  const onAreaClick = (e: React.MouseEvent): void => {
    const target = e.target as Element
    if (target.closest('.limits-x') || !target.closest('.limits-head, .limits-line')) return
    show(view === 'full' ? 'line' : 'full')
  }
  return (
    <section className="limits" data-state={view} data-multi={multi || undefined} aria-label={caption} onClick={onAreaClick}>
      <UsageHead
        engine={multi ? shown.engine : undefined}
        caption={caption}
        full={view === 'full'}
        folded={view === 'line' ? folded : undefined}
        onHide={() => show('hidden')}
      />
      {view === 'full' ? (
        <UsageFull
          shown={shown}
          others={multi ? engines.filter((e) => e !== shown) : []}
          onOpen={(to) => setSwap({ from: selected, to })}
        />
      ) : (
        row
      )}
    </section>
  )
}

interface HeadProps {
  engine: AgentEngine | undefined
  caption: string
  full: boolean
  folded: string | undefined
  onHide: () => void
}

function UsageHead({ engine, caption, full, folded, onHide }: HeadProps): React.JSX.Element {
  const Mark = engine && ENGINE_MARK[engine]
  const t = useT()
  const expTitle = full ? t('common.showLess') : folded ? t('chrome.usage.showAllWhy', { why: folded }) : t('chrome.usage.showAll')
  return (
    <div className="limits-head">
      {Mark && <Mark className="em" aria-hidden="true" />}
      <span className="limits-cap">{caption}</span>
      <button
        className={`limits-btn limits-exp${folded ? ' warn' : ''}`}
        aria-expanded={full}
        aria-controls="limitsMore"
        data-tip={expTitle}
        aria-label={expTitle}
      >
        <ChevronUp />
      </button>
      <button className="limits-btn limits-x" data-tip={t('chrome.usage.hide')} aria-label={t('chrome.usage.hide')} onClick={onHide}>
        <Close aria-hidden="true" />
      </button>
    </div>
  )
}

const PEEK_OPEN_MS = 200

interface PullProps {
  caption: string
  why: string | undefined
  folded: string | undefined
  onShow: (view: View) => void
  children: React.ReactNode
}

function UsagePull({ caption, why, folded, onShow, children }: PullProps): React.JSX.Element {
  const t = useT()
  const pull = useRef<HTMLButtonElement>(null)
  const [raised, setRaised] = useState(false)
  const fuse = useMemo(() => hoverFuse(setRaised, PEEK_OPEN_MS), [])
  useEffect(() => fuse.cancel, [fuse])
  const focused = (): boolean => pull.current!.matches(':focus-visible')
  const showAll = folded && t('chrome.usage.showAllWhy', { why: folded })
  return (
    <section
      className="limits"
      data-state="hidden"
      data-peek={raised || undefined}
      aria-label={caption}
      onMouseEnter={fuse.enter}
      onMouseLeave={() => focused() || fuse.leave()}
    >
      <div className="limits-peek">
        <div
          className="limits-up"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => onShow((e.target as Element).closest('.limits-exp') ? 'full' : 'line')}
        >
          {children}
          {showAll && (
            <button className="limits-btn limits-exp warn" tabIndex={-1} data-tip={showAll} aria-label={showAll}>
              <ChevronUp />
            </button>
          )}
        </div>
      </div>
      <button
        ref={pull}
        className={`limits-pull${why ? ' warn' : ''}`}
        aria-label={why ? t('chrome.usage.showWhy', { why }) : t('chrome.usage.show')}
        onClick={() => onShow('line')}
        onFocus={() => focused() && setRaised(true)}
        onBlur={() => setRaised(false)}
      >
        <Clock />
        <ChevronUp />
      </button>
    </section>
  )
}

interface FullProps {
  shown: UsageEngine
  others: UsageEngine[]
  onOpen: (engine: AgentEngine) => void
}

function UsageFull({ shown, others, onOpen }: FullProps): React.JSX.Element {
  return (
    <div className="limits-more" id="limitsMore">
      <div className="eng-wins">
        {shown.note && <ReachedNote note={shown.note} />}
        {byGroup(shown.rows).map((rows) => (
          <Fragment key={rows[0]!.group ?? ''}>
            {rows[0]!.group && <span className="lgroup">{rows[0]!.group}</span>}
            {rows.map((r) => (
              <OwnLimit key={r.label} row={r} />
            ))}
          </Fragment>
        ))}
        {shown.age && <span className="limits-age">{shown.age}</span>}
      </div>
      {others.length > 0 && (
        <div className="eng-list">
          {others.map((e, slot) => (
            <EngineLimit key={slot} engine={e.engine} rows={e.rows} onOpen={() => onOpen(e.engine)} />
          ))}
        </div>
      )}
    </div>
  )
}
