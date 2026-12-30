// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ComponentType, type ReactNode } from 'react'
import type { CallValue } from '@shared/card-values'
import { useT } from '../../../i18n'
import { PlainText, type CardText } from './CardCode'
import { Codes } from './HiddenCodes'

const WELL_LINES = 12
const WELL_CHARS = 1200
const VALUE_LINES = 2
const VALUE_CHARS = 200

const headOf = (text: string, lines: number, chars: number): string => text.split('\n').slice(0, lines).join('\n').slice(0, chars)

function WellToggle({ open, lines, onToggle }: { open: boolean; lines: number; onToggle: () => void }) {
  const t = useT()
  return (
    <button type="button" className="well-more" aria-expanded={open} onClick={onToggle}>
      {open ? t('common.showLess') : t('thread.approval.showAll', { count: lines })}
    </button>
  )
}

export function ClampedWell({ text, as: Shown = PlainText }: { text: string; as?: ComponentType<CardText> }) {
  const [open, setOpen] = useState(false)
  const head = headOf(text, WELL_LINES, WELL_CHARS)
  const long = head.length < text.length
  const isCut = long && !open
  const cut = text[head.length] === '\n' ? head : `${head} …`
  return (
    <div className="dc-well perm-cmd">
      <Shown text={text} shown={isCut ? cut : text} kept={isCut ? head.length : text.length} />
      {long && <WellToggle open={open} lines={text.split('\n').length} onToggle={() => setOpen(!open)} />}
    </div>
  )
}

function shortValue(value: string): string {
  const head = headOf(value, VALUE_LINES, VALUE_CHARS)
  return head.length < value.length ? `${head.trimEnd()} …` : value
}

function isLong(values: CallValue[]): boolean {
  const lines = values.reduce((n, v) => n + v.value.split('\n').length, 0)
  const chars = values.reduce((n, v) => n + v.name.length + v.value.length, 0)
  return Math.max(values.length, lines) > WELL_LINES || chars > WELL_CHARS
}

function ValueRow({ name, value }: CallValue): ReactNode {
  const [first = '', ...rest] = value.split('\n')
  return (
    <div className="dc-val">
      <span className="k">
        <Codes text={name} />:
      </span>{' '}
      <Codes text={first} />
      {rest.map((line, i) => (
        <span key={i} className="in">
          {line ? <Codes text={line} /> : '\u00a0'}
        </span>
      ))}
    </div>
  )
}

export function ValuesWell({ values }: { values: CallValue[] }) {
  const [open, setOpen] = useState(false)
  if (!values.length) return null
  const long = isLong(values)
  const cut = long && !open
  return (
    <div className="dc-well dc-vals">
      {(cut ? values.slice(0, WELL_LINES) : values).map((v, i) => (
        <ValueRow key={i} name={cut ? shortValue(v.name) : v.name} value={cut ? shortValue(v.value) : v.value} />
      ))}
      {long && <WellToggle open={open} lines={1} onToggle={() => setOpen(!open)} />}
    </div>
  )
}
