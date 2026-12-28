// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { sessionStatus, turnRunning } from '../../store/session-status'
import { sessionEngineOf } from '../../store/context-window'
import { useNow } from '../lib/useNow'
import { isComposing } from '../lib/keyboard'
import {
  atRest,
  coarseIdle,
  deriveForecast,
  forecastFamily,
  forecastVisible,
  fmtBurn,
  type ForecastFamily
} from '../lib/burn'

import type { MessageKey } from '@shared/i18n'
import { useT } from '../../i18n'
import { richFormat } from '../../i18n/rich'

const api = window.api

const CLOSER: Record<ForecastFamily, MessageKey> = {
  away: 'composer.burn.closer.away',
  switch: 'composer.burn.closer.switch',
  generic: 'composer.burn.closer.generic'
}

export function BurnForecast() {
  const t = useT()
  const activeId = useStore((s) => s.activeId)
  const external = useStore((s) => sessionEngineOf(s, s.activeId) !== 'claude')
  const status = useStore((s) => (activeId ? (sessionStatus(s, activeId) ?? 'idle') : 'idle'))
  const running = useStore((s) => turnRunning(s, activeId))
  const contextTokens = useStore((s) =>
    activeId ? (s.usage[activeId]?.contextTokens ?? 0) : 0
  )
  const lastActiveAt = useStore(
    (s) => s.sessions.find((x) => x.id === activeId)?.lastActiveAt
  )
  const model = useStore((s) => (activeId ? s.effectiveOptions(activeId).model : undefined))
  const visible = useStore((s) => (activeId ? forecastVisible(s, activeId) : false))
  const forecast = useStore((s) => (activeId ? s.forecast[activeId] : null))
  const setForecast = useStore((s) => s.setForecast)
  const dismissForecast = useStore((s) => s.dismissForecast)
  const openContextPanel = useStore((s) => s.openContextPanel)
  const openSettings = useStore((s) => s.openSettings)
  const [noteOpen, setNoteOpen] = useState(false)
  const [tipOpen, setTipOpen] = useState(false)

  useEffect(() => {
    if (external || !activeId || !atRest(status) || running) return
    let stale = false
    const check = () =>
      api.predictColdWrite(activeId).then(
        (risk) => {
          if (!stale)
            setForecast(activeId, deriveForecast(risk, contextTokens, lastActiveAt, Date.now(), model))
        },
        () => {}
      )
    check()
    const t = setInterval(() => {
      if (!document.hidden) void check()
    }, 30_000)
    return () => {
      stale = true
      clearInterval(t)
    }
  }, [external, activeId, status, running, contextTokens, lastActiveAt, setForecast])

  useEffect(() => {
    setNoteOpen(false)
    setTipOpen(false)
  }, [activeId, visible])

  useEffect(() => {
    if (!noteOpen) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isComposing(e)) return
      e.preventDefault()
      setNoteOpen(false)
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [noteOpen])

  const now = useNow(visible)

  if (external || !visible || !forecast || !activeId) return null

  const tokens = <b>{t('composer.burn.tokens', { count: forecast.tokens, tokens: fmtBurn(forecast.tokens) })}</b>
  const idleMs = forecast.lastReplyAt != null ? now - forecast.lastReplyAt : null
  const family = forecastFamily(forecast.reason, idleMs)
  const lead = richFormat(
    (m) =>
      family === 'away'
        ? t('composer.burn.lead.away', { idle: coarseIdle(idleMs!), ...m })
        : t(family === 'switch' ? 'composer.burn.lead.switch' : 'composer.burn.lead.generic', m),
    { tokens }
  )

  return (
    <>
      <div className="forecast" role="note">
        <span className="fc-lead">{lead}</span>
        <button
          className="fc-why"
          type="button"
          aria-expanded={noteOpen}
          aria-controls="coldNote"
          onClick={() => setNoteOpen((o) => !o)}
        >
          {t('composer.burn.why')}
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M6 4l4 4-4 4" />
          </svg>
        </button>
        <button
          className="fc-x"
          data-tip={t('composer.burn.dismiss')}
          aria-label={t('composer.burn.dismissLabel')}
          onClick={() => dismissForecast(activeId)}
        >
          <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {noteOpen && (
        <div className="coldnote" id="coldNote" role="region" aria-label={t('composer.burn.noteLabel')}>
          <span className="lbl">{t('composer.burn.noteTitle')}</span>
          <p>
            {richFormat((m) => t('composer.burn.note', { tokens: fmtBurn(forecast.tokens), ...m }), {
              warm: <b>{t('composer.burn.warm')}</b>,
              cold: <b>{t('composer.burn.cold')}</b>
            })}
          </p>
          <p>{t(CLOSER[family])}</p>
          <div className="cn-tip">
            <button
              className="cn-tip-head"
              type="button"
              aria-expanded={tipOpen}
              aria-controls="cnTipMore"
              onClick={() => setTipOpen((o) => !o)}
            >
              <svg className="cn-chev" viewBox="0 0 10 10" strokeWidth="1.5">
                <path d="M3 1.5L7 5l-4 3.5" />
              </svg>
              {t('composer.burn.tipHead')}
            </button>
            {tipOpen && (
              <div className="cn-more" id="cnTipMore">
                <p>{t('composer.burn.tipBody')}</p>
                <button className="cn-cta" type="button" onClick={() => openSettings('claude')}>
                  {t('composer.burn.turnOn')}
                  <svg viewBox="0 0 14 14" strokeWidth="1.5">
                    <path d="M5 3h6v6M11 3L4 10" />
                  </svg>
                </button>
                <p className="cn-manual">{t('composer.burn.manual')}</p>
              </div>
            )}
          </div>
          <button className="cn-usage" type="button" onClick={openContextPanel}>
            {t('composer.burn.fullUsage')}
            <svg viewBox="0 0 14 14" strokeWidth="1.5">
              <path d="M5 3h6v6M11 3L4 10" />
            </svg>
          </button>
        </div>
      )}
    </>
  )
}
