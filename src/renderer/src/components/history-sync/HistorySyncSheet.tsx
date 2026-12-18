// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { HistoryCandidate } from '@shared/protocol'
import { useStore } from '../../store'
import { readyEngines } from '../../store/engine-ready'
import { CloseButton, SheetFrame } from '../signin/SheetFrame'
import { Button, Checkbox, Field } from '../controls'
import { useT } from '../../i18n'
import { preselected, skippedOf } from './preselect'

const FILTER_FROM = 12

export function HistorySyncSheet() {
  const ready = useStore((s) => readyEngines(s).length > 0)
  const checked = useStore((s) => s.historyChecked)
  const check = useStore((s) => s.checkHistorySync)
  const offer = useStore((s) => s.historyOffer)

  useEffect(() => {
    if (ready && !checked) void check()
  }, [ready, checked, check])

  return offer && offer.length > 0 ? <Offer candidates={offer} /> : null
}

function Offer({ candidates }: { candidates: HistoryCandidate[] }) {
  const t = useT()
  const apply = useStore((s) => s.applyHistorySync)
  const close = useStore((s) => s.closeHistoryOffer)
  const [picked, setPicked] = useState(() => preselected(candidates))
  const [auto, setAuto] = useState(true)
  const [filter, setFilter] = useState('')

  const needle = filter.trim().toLowerCase()
  const shown = needle ? candidates.filter((c) => c.path.toLowerCase().includes(needle)) : candidates
  const sessions = candidates.reduce((n, c) => n + c.sessionCount, 0)
  const toggle = (path: string, on: boolean): void =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(path)
      else next.delete(path)
      return next
    })
  const pickAll = (on: boolean): void =>
    setPicked((prev) => {
      const next = new Set(prev)
      for (const c of shown) if (c.exists) on ? next.add(c.path) : next.delete(c.path)
      return next
    })

  return (
    <SheetFrame title={t('chrome.historySync.title')} wide onClose={() => close(false)}>
      <div className="si-body hs-body">
        <p>{t('chrome.historySync.found', { projects: candidates.length, sessions })}</p>
        {candidates.length >= FILTER_FROM && (
          <div className="hs-tools">
            <Field
              className="hs-filter"
              type="search"
              value={filter}
              placeholder={t('chrome.historySync.filter')}
              aria-label={t('chrome.historySync.filter')}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Button small onClick={() => pickAll(true)}>
              {t('chrome.historySync.all')}
            </Button>
            <Button small onClick={() => pickAll(false)}>
              {t('chrome.historySync.none')}
            </Button>
          </div>
        )}
        <ul className="hs-list" aria-label={t('chrome.historySync.listLabel')}>
          {shown.map((c) => (
            <li key={c.path} className={c.exists ? undefined : 'gone'}>
              <Checkbox checked={picked.has(c.path)} disabled={!c.exists} onChange={(on) => toggle(c.path, on)}>
                <span className="hs-name">{c.name}</span>
                <span className="hs-path">{c.path}</span>
                <span className="hs-meta">
                  {c.exists
                    ? t('chrome.historySync.meta', {
                        count: c.sessionCount,
                        engines: c.engines.map((e) => t(`chrome.historySync.engine.${e}`)).join(', '),
                        when: new Date(c.lastActiveAt).toLocaleDateString()
                      })
                    : t('chrome.historySync.missing')}
                </span>
              </Checkbox>
            </li>
          ))}
        </ul>
        <Checkbox checked={auto} onChange={setAuto}>
          {t('chrome.historySync.auto')}
        </Checkbox>
        <p className="hs-note">{t('chrome.historySync.note')}</p>
      </div>
      <div className="sheet-actions">
        <Button onClick={() => close(true)}>{t('chrome.historySync.never')}</Button>
        <CloseButton label={t('chrome.historySync.later')} onClick={() => close(false)} />
        <Button variant="primary" autoFocus disabled={picked.size === 0} onClick={() => void apply([...picked], auto, skippedOf(candidates, picked))}>
          {t('chrome.historySync.sync', { count: picked.size })}
        </Button>
      </div>
    </SheetFrame>
  )
}
