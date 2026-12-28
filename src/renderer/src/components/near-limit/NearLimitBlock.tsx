// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { AgentEngine, NearLimitWarning } from '@shared/protocol'
import { nearLimitKeepTip, nearLimitSheetFact, nearLimitSheetThen } from '@shared/near-limit'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import { nearLimitAgeTip, nearLimitListed, nearLimitStale, type NearLimitRow } from '../lib/near-limit'
import { NearLimitList } from './NearLimitList'
import { useNamedEngine, useNearLimitRows } from './useNearLimitRows'
import { useT } from '../../i18n'
import { Button } from '../controls'

interface BlockProps {
  engine: AgentEngine
  windows: NearLimitWarning[]
  now: number
  onOutcome: (text: string) => void
  onLeave: () => void
}

export function NearLimitBlock({ engine, windows, now, onOutcome, onLeave }: BlockProps) {
  const [stopped, setStopped] = useState<ReadonlySet<string>>(new Set())
  const rows = useNearLimitRows(engine, stopped)
  const named = useNamedEngine(engine)
  const stop = useStore((s) => s.stopForPlanLimit)
  const t = useT()
  const keepRef = useRef<HTMLButtonElement>(null)

  const answered = stopped.size > 0
  const onStop = (row: NearLimitRow, button: HTMLButtonElement): void => {
    if (document.activeElement === button) nextAnswer(button, keepRef.current)?.focus()
    void stop(row.sessionId)
    setStopped((s) => new Set(s).add(row.sessionId))
  }
  const listed = rows.filter((r) => nearLimitListed(r, stopped.has(r.sessionId)))

  return (
    <div className="nl-block" data-engine={engine}>
      <NearLimitWindows windows={windows} now={now} engine={named} />
      <NearLimitList rows={listed} stopped={stopped} onStop={onStop} onOutcome={onOutcome} now={now} engine={named} />
      <div className="sheet-actions">
        <Button
          className="nl-keep"
          ref={keepRef}
          data-tip={answered ? undefined : nearLimitKeepTip(t, windows)}
          onClick={onLeave}
        >
          {answered ? t('common.done') : t('chrome.nl.keepGoing')}
        </Button>
      </div>
    </div>
  )
}

function nextAnswer(button: HTMLButtonElement, wayOut: HTMLElement | null): HTMLElement | null {
  const row = button.closest('li')
  const all = [...(button.closest('ul')?.querySelectorAll('button') ?? [])]
  return all.slice(all.indexOf(button) + 1).find((b) => !row?.contains(b)) ?? wayOut
}

function NearLimitWindows({ windows, now, engine }: { windows: NearLimitWarning[]; now: number; engine: AgentEngine | undefined }) {
  const t = useT()
  return (
    <div className="nl-wins">
      {windows.map((w) => {
        const [before, pct, after] = nearLimitSheetFact(t, w, engine && ENGINE_NAME[engine])
        const then = nearLimitSheetThen(t, w, now)
        return (
          <p key={w.windowId} className="nl-win">
            <span className="nl-fact">
              {before}
              <span className="nl-pct">{pct}</span>
              {after}
              {nearLimitStale(w, now) && (
                <>
                  {' '}
                  <span className="nl-age" data-tip={nearLimitAgeTip(w, now)}>
                    {t('chrome.nl.lastReading')}
                  </span>
                </>
              )}
            </span>
            {then && <span className="nl-then"> {then}</span>}
          </p>
        )
      })}
    </div>
  )
}
