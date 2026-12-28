// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../../store'
import { FoldChevron } from '../actions/FoldChevron'
import { fmtDuration, fmtTokens } from '../../lib/format'
import { Facts } from '../../lib/FactDot'
import { ThinkingEye, useThinkingPosture } from './ThinkingEye'
import { useRibbonMotion, ribbonClass } from './thinking-motion'
import { useDeparture } from '../hooks/useThinkingDeparture'
import { getT, useT } from '../../../i18n'
import type { ThinkingLine } from '../units'
import { useCommandWait } from './command-wait'

function ribbonLabel(item: ThinkingLine): { verb: string; dur?: string; meta?: string } {
  const t = getT()
  const parts: string[] = []
  if (item.tokens) parts.push(t('thread.thinking.tokens', { count: item.tokens, tokens: fmtTokens(item.tokens) }))
  if (!item.streaming) {
    if (item.durationMs)
      return { verb: t('thread.thinking.thoughtFor'), dur: fmtDuration(Math.max(1, Math.round(item.durationMs / 1000))) }
    return parts.length ? { verb: t('thread.thinking.thought'), meta: parts.join(' · ') } : { verb: t('thread.thinking.thought') }
  }
  return { verb: t('thread.thinking.thinking'), ...(parts.length ? { meta: parts.join(' · ') } : {}) }
}

function ThinkingSentence({
  label,
  alive
}: {
  label: ReturnType<typeof ribbonLabel>
  alive: boolean
}) {
  return (
    <span className={`think-sent${alive ? ' crest' : ''}`}>
      <span className="act-verb think-verb">
        {label.verb}
        {label.dur && <span className="th-dur">{label.dur}</span>}
      </span>
      {label.meta && (
        <span className="think-meta">
          <Facts text={label.meta} />
        </span>
      )}
    </span>
  )
}

export function ThinkingRow({ item, grouped }: { item: ThinkingLine; grouped?: boolean | undefined }) {
  const t = useT()
  const posture = useThinkingPosture()
  const claim = useStore((s) => s.thinkingClaims[item.id])
  const setThinkingClaim = useStore((s) => s.setThinkingClaim)
  const hidden = posture === 'hidden'
  const departure = useDeparture(item.id)
  const m = useRibbonMotion({ item, hidden, claim, departure })

  const expandable = item.text.length > 0
  const open = expandable && (m.departing && m.byHand ? true : (claim ?? posture === 'expanded'))
  const toggle = (): void => [item.id, ...(item.also ?? [])].forEach((id) => setThinkingClaim(id, !open, !grouped))
  const waitingOn = useCommandWait(item)
  const label = waitingOn ? { verb: t('thread.band.bgWait', { count: waitingOn }) } : ribbonLabel(m.showLive ? { ...item, streaming: true } : item)
  return (
    <div ref={m.rowRef} className={ribbonClass(m, open, expandable)}>
      <div
        className={`act-h${expandable ? ' expandable' : ''}`}
        onClick={expandable || item.streaming ? toggle : undefined}
      >
        <ThinkingSentence label={label} alive={m.alive} />
        <ThinkingEye />
        <span className="act-target">
          {!expandable && !item.streaming && (
            <span className="think-gone">{t('thread.thinking.notKept')}</span>
          )}
        </span>
        {expandable && (
          <FoldChevron
            open={open}
            label={t(open ? 'thread.thinking.hide' : 'thread.thinking.show')}
            chevClass="act-chev"
            className="think-chev"
            onToggle={toggle}
          />
        )}
      </div>
      {open && (
        <div className="act-body">
          <div className="think-text">{item.text}</div>
        </div>
      )}
    </div>
  )
}
