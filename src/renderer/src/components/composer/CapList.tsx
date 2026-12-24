// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { MessageKey } from '@shared/i18n'
import { FilterField } from '../lib/FilterField'
import { useT } from '../../i18n'
import { withText } from '../../i18n/lazy'

export const BOX_TICK = (
  <svg viewBox="0 0 12 12" fill="none" strokeWidth={2}>
    <path d="M2 6.5L4.8 9 10 3.5" />
  </svg>
)

export function matches(query: string, ...fields: (string | undefined)[]): boolean {
  const q = query.trim().toLowerCase()
  return !q || fields.some((f) => f?.toLowerCase().includes(q))
}

export interface CapDetail {
  name: string
  kind: 'skill' | 'MCP server' | 'ChatGPT app'
  desc: string | undefined
  status?: { line: string; fail: boolean } | undefined
  src: ReactNode
}

export function CapRow({
  on,
  name,
  prov,
  provTitle,
  disabled,
  fixed,
  onToggle,
  onPeek,
  children
}: {
  on: boolean
  name: string
  prov?: string | undefined
  provTitle?: string
  disabled?: boolean
  fixed?: boolean | undefined
  onToggle?: (() => void) | undefined
  onPeek: (row: HTMLElement) => void
  children?: ReactNode
}) {
  const check = fixed ? {} : { role: 'checkbox', 'aria-checked': on, onClick: onToggle }
  return (
    <div
      className={`cap-row${on ? ' on' : ''}${disabled ? ' inert' : ''}${fixed ? ' fixed' : ''}`}
      onMouseEnter={(e) => onPeek(e.currentTarget)}
    >
      <button
        type="button"
        {...check}
        className="cap-hit"
        disabled={disabled}
        onFocus={(e) => onPeek(e.currentTarget.parentElement!)}
      >
        {!fixed && (
          <span className="box" aria-hidden="true">
            {BOX_TICK}
          </span>
        )}
        <b>{name}</b>
        {prov && (
          <span className="prov" data-tip={provTitle}>
            {prov}
          </span>
        )}
      </button>
      {children}
    </div>
  )
}

const CARD_GRACE_MS = 160

export function useCapCard() {
  const [peek, setPeek] = useState<{ key: string; top: number } | null>(null)
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hold = (): void => clearTimeout(leaving.current)
  return {
    peek,
    show: (key: string) => (row: HTMLElement) => {
      hold()
      setPeek({ key, top: row.offsetTop - (row.parentElement?.scrollTop ?? 0) })
    },
    hide: () => {
      hold()
      leaving.current = setTimeout(() => setPeek(null), CARD_GRACE_MS)
    },
    hold
  }
}

const KIND: Record<CapDetail['kind'], MessageKey> = {
  skill: 'composer.cap.kind.skill',
  'MCP server': 'composer.cap.kind.mcp',
  'ChatGPT app': 'composer.cap.kind.app'
}

export function CapCard({ detail, top, card }: { detail: CapDetail; top: number; card?: Pick<ReturnType<typeof useCapCard>, 'hold' | 'hide'> }) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const room = el.parentElement!.offsetHeight - el.offsetHeight
    el.style.top = `${Math.min(top, room)}px`
    el.classList.remove('flip')
    el.classList.toggle('flip', el.getBoundingClientRect().right > document.documentElement.clientWidth)
  }, [top, detail])
  return (
    <div ref={ref} className="at-preview cap-card" aria-live="polite" onMouseEnter={card?.hold} onMouseLeave={card?.hide}>
      <div className="ap-title">
        {detail.name}
        <span className="ap-kind">{t(KIND[detail.kind])}</span>
      </div>
      {}
      {(detail.desc || detail.kind === 'skill') && <div className="ap-desc">{detail.desc || t('composer.cap.noDescription')}</div>}
      {detail.status && (
        <div className={`ap-st${detail.status.fail ? ' fail' : ''}`}>{detail.status.line}</div>
      )}
      <div className="ap-src">{detail.src}</div>
    </div>
  )
}

export function CapSearch({
  value,
  placeholder,
  label,
  onChange
}: {
  value: string
  placeholder: string
  label: string
  onChange: (v: string) => void
}) {
  return (
    <div className="cap-search">
      <FilterField
        autoFocus
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

const NEXT_TURN_NOTE = withText({}, { text: 'composer.cap.nextTurn' })
export const FIRST_TURN_NOTE = withText({}, { text: 'composer.cap.firstTurn' })

export function CapFoot({ link, onLink, note = NEXT_TURN_NOTE }: { link?: string; onLink?: () => void; note?: { text: string } }) {
  return (
    <div className="cap-foot">
      <span>{note.text}</span>
      {link && (
        <button type="button" className="cap-link" onClick={onLink}>
          {link}
        </button>
      )}
    </div>
  )
}
