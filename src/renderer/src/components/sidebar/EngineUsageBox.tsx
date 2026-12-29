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

type View = 'line' | 'full'
const VIEW_KEY = 'planUsageView'
const PICK_KEY = 'planUsagePick'
const loadHidden = (): boolean => localStorage.getItem(VIEW_KEY) === 'hidden'
const loadView = (): View => (localStorage.getItem(loadHidden() ? PICK_KEY : VIEW_KEY) === 'line' ? 'line' : 'full')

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
  const [hidden, setHidden] = useState(loadHidden)
  const [opened, setOpened] = useState(false)
  const { engines, selected, multi } = useUsageEngines(opened)
  const t = useT()
  const show = (next: View, hide = false): void => {
    log('plan-usage', { view: hide ? 'hidden' : next })
    localStorage.setItem(VIEW_KEY, hide ? 'hidden' : next)
    localStorage.setItem(PICK_KEY, next)
    setView(next)
    setHidden(hide)
    setOpened(next === 'full' && !hide)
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

  const onAreaClick = (e: React.MouseEvent): void => {
    const target = e.target as Element
    if (target.closest('.limits-x') || !target.closest('.limits-head, .limits-line')) return
    show(view === 'full' ? 'line' : 'full')
  }
  const contents = (
    <>
      <UsageHead
        engine={multi ? shown.engine : undefined}
        caption={caption}
        full={view === 'full'}
        folded={view === 'line' ? folded : undefined}
        raised={hidden}
        onHide={() => show(view, true)}
      />
      {view === 'full' ? (
        <UsageFull
          shown={shown}
          others={multi ? engines.filter((e) => e !== shown) : []}
          raised={hidden}
          onOpen={(to) => setSwap({ from: selected, to })}
        />
      ) : (
        row
      )}
    </>
  )
  return hidden ? (
    <UsagePull caption={caption} why={shown.note?.join(' · ') ?? hotNames(engines, multi)[0]} view={view} multi={multi} onShow={show}>
      {contents}
    </UsagePull>
  ) : (
    <section className="limits" data-state={view} data-multi={multi || undefined} aria-label={caption} onClick={onAreaClick}>
      {contents}
    </section>
  )
}

interface HeadProps {
  engine: AgentEngine | undefined
  caption: string
  full: boolean
  folded: string | undefined
  raised: boolean
  onHide: () => void
}

function UsageHead({ engine, caption, full, folded, raised, onHide }: HeadProps): React.JSX.Element {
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
        tabIndex={raised ? -1 : undefined}
        data-tip={expTitle}
        data-tip-above={full || undefined}
        aria-label={expTitle}
      >
        <ChevronUp />
      </button>
      <button
        className="limits-btn limits-x"
        data-tip={t('chrome.usage.hide')}
        data-tip-above={full || undefined}
        aria-label={t('chrome.usage.hide')}
        onClick={onHide}
      >
        <Close aria-hidden="true" />
      </button>
    </div>
  )
}

const PEEK_OPEN_MS = 200

interface PullProps {
  caption: string
  why: string | undefined
  view: View
  multi: boolean
  onShow: (view: View) => void
  children: React.ReactNode
}

function UsagePull({ caption, why, view, multi, onShow, children }: PullProps): React.JSX.Element {
  const t = useT()
  const pull = useRef<HTMLButtonElement>(null)
  const [raised, setRaised] = useState(false)
  const fuse = useMemo(() => hoverFuse(setRaised, PEEK_OPEN_MS), [])
  useEffect(() => fuse.cancel, [fuse])
  const focused = (): boolean => pull.current!.matches(':focus-visible')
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
          className="limits limits-up"
          data-state={view}
          data-multi={multi || undefined}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => onShow((e.target as Element).closest('.limits-exp') ? 'full' : view)}
        >
          {children}
        </div>
      </div>
      <button
        ref={pull}
        className={`limits-pull${why ? ' warn' : ''}`}
        aria-label={why ? t('chrome.usage.showWhy', { why }) : t('chrome.usage.show')}
        onClick={() => onShow(view)}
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
  raised: boolean
  onOpen: (engine: AgentEngine) => void
}

function UsageFull({ shown, others, raised, onOpen }: FullProps): React.JSX.Element {
  return (
    <div className="limits-more" id="limitsMore" inert={raised}>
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
