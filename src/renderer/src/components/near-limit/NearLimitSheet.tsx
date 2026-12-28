// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine, NearLimitWarning } from '@shared/protocol'
import { namedNearLimitEngine, nearLimitTitle } from '@shared/near-limit'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import { lastKnownAuth } from '../../store/engine-ready'
import { shownStatuses } from '../../store/session-status'
import { focusComposer } from '../lib/composerRecovery'
import { nearLimitArrival, nearLimitLive, nearLimitRunningCount } from '../lib/near-limit'
import { useNow } from '../lib/useNow'
import { useConfirmKeys } from '../lib/overlay/useConfirmKeys'
import { onEscape } from '../lib/overlay/escape'
import { Close } from '../icons'
import { NearLimitBlock } from './NearLimitBlock'
import { useNearLimitRoster } from './useNearLimitRows'
import { useT } from '../../i18n'

export const ENGINE_ORDER: readonly AgentEngine[] = ['claude', 'codex']

const SETTLE_MS = 600

interface Block {
  engine: AgentEngine
  windows: NearLimitWarning[]
}

export function NearLimitSheet() {
  const warnings = useStore((s) => s.nearLimit)
  const running = useStore(
    useShallow((s) =>
      ENGINE_ORDER.map((e) =>
        s.nearLimit.length > 0 ? nearLimitRunningCount({ ...s, statuses: shownStatuses(s) }, e) : 0
      )
    )
  )
  const named = useStore(useShallow((s) => ENGINE_ORDER.map((e) => namedNearLimitEngine(e, lastKnownAuth(s)))))
  const now = useNow(warnings.length > 0)
  const [say, setSay] = useState(() => ENGINE_ORDER.map(() => ''))
  const [arrival, setArrival] = useState({ n: 0, shown: ENGINE_ORDER.map(() => false) })

  const live = warnings.filter((w) => nearLimitLive(w, now))
  const groups = ENGINE_ORDER.map((engine) => ({ engine, windows: live.filter((w) => w.engine === engine) }))
  const shown = groups.map((g) => g.windows.length > 0)
  if (shown.some((s, i) => s !== arrival.shown[i])) {
    const opened = !arrival.shown.includes(true) && shown.includes(true)
    setArrival({ n: arrival.n + (opened ? 1 : 0), shown })
    setSay(say.map((line, i) => (shown[i] && !arrival.shown[i] ? arrivalLine(groups[i]!, running[i]!, now, named[i]) : line)))
  }
  const sayFor = (engine: AgentEngine) => (text: string) => setSay((s) => s.map((line, i) => (ENGINE_ORDER[i] === engine ? text : line)))

  return (
    <>
      {shown.includes(true) && (
        <SheetShell key={arrival.n} blocks={groups.filter((g) => g.windows.length > 0)} now={now} sayFor={sayFor} />
      )}
      {ENGINE_ORDER.map((engine, i) => (
        <div key={engine} className="vh" aria-live="polite">
          {say[i]}
        </div>
      ))}
    </>
  )
}

function arrivalLine(block: Block, running: number, now: number, named: AgentEngine | undefined): string {
  return nearLimitArrival(block.windows, running, now, named && ENGINE_NAME[named])
}

interface ShellProps {
  blocks: Block[]
  now: number
  sayFor: (engine: AgentEngine) => (text: string) => void
}

function SheetShell({ blocks, now, sayFor }: ShellProps) {
  useNearLimitRoster()
  const keepGoing = useStore((s) => s.keepGoingNearLimit)
  const [settling, setSettling] = useState(true)
  const titleId = useId()
  const t = useT()
  const sheetRef = useRef<HTMLElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  useConfirmKeys(sheetRef, false)

  useEffect(() => {
    const timer = setTimeout(() => setSettling(false), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [])
  useLayoutEffect(() => {
    const sheet = sheetRef.current
    return () => {
      if (sheet?.contains(document.activeElement)) goBack(returnTo.current)
    }
  }, [])

  const leave = (engine?: AgentEngine): void => {
    const back = returnTo.current
    const rest = blocks.filter((b) => engine !== undefined && b.engine !== engine)
    keepGoing(engine)
    if (rest.length === 0) goBack(back)
    else sheetRef.current?.querySelector<HTMLElement>(`[data-engine="${rest[0]!.engine}"] .nl-keep`)?.focus()
  }
  const noteReturn = (e: FocusEvent<HTMLElement>): void => {
    const from = e.relatedTarget
    if (from instanceof HTMLElement && !e.currentTarget.contains(from)) returnTo.current = from
  }
  const all = blocks.flatMap((b) => b.windows)

  return (
    <section
      ref={sheetRef}
      className={`sheet nl arrive${settling ? ' settling' : ''}${blocks.length > 1 ? ' two' : ''}`}
      aria-labelledby={titleId}
      onFocus={noteReturn}
      onKeyDown={onEscape(() => leave())}
    >
      <div className="sheet-head">
        <b id={titleId}>{nearLimitTitle(t, all)}</b>
        {blocks.length > 1 && (
          <button type="button" className="nl-close" aria-label={t('common.close')} data-tip={t('common.close')} onClick={() => leave()}>
            <Close aria-hidden="true" />
          </button>
        )}
      </div>
      {blocks.map((b) => (
        <NearLimitBlock key={b.engine} {...b} now={now} onOutcome={sayFor(b.engine)} onLeave={() => leave(b.engine)} />
      ))}
    </section>
  )
}

function goBack(back: HTMLElement | null): void {
  if (back?.isConnected) back.focus()
  else focusComposer()
}
