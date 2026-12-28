// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ElicitationField, ElicitationValue } from '@shared/protocol'
import type { FieldProblem } from '@shared/mcp-elicitation-form'
import type { MessageKey } from '@shared/i18n'
import { Codes } from './HiddenCodes'
import { getT, useT } from '../../../i18n'
import { Choice } from './CardControls'

type Value = ElicitationValue | undefined
type Kind<K extends ElicitationField['kind']> = Extract<ElicitationField, { kind: K }>
interface ControlProps<F> {
  f: F
  value: Value
  set: (v: Value) => void
  bad: boolean
}

const INPUT_TYPE = { email: 'email', uri: 'url', date: 'date', 'date-time': 'text' } as const

const FORMAT_ERROR: Record<NonNullable<Kind<'text'>['format']>, MessageKey> = {
  email: 'thread.field.error.email',
  uri: 'thread.field.error.uri',
  date: 'thread.field.error.date',
  'date-time': 'thread.field.error.date'
}

export function numberRange(min: number | undefined, max: number | undefined): string | undefined {
  const t = getT()
  if (min !== undefined && max !== undefined) return t('thread.field.range.between', { min: String(min), max: String(max) })
  if (min !== undefined) return t('thread.field.range.min', { min: String(min) })
  return max === undefined ? undefined : t('thread.field.range.max', { max: String(max) })
}

function rangeError(f: Kind<'number'>): string {
  const t = getT()
  const { minimum: min, maximum: max } = f
  if (min !== undefined && max !== undefined) return t('thread.field.error.between', { min: String(min), max: String(max) })
  return min !== undefined ? t('thread.field.error.min', { min: String(min) }) : t('thread.field.error.max', { max: String(max) })
}

export function problemText(f: ElicitationField, p: FieldProblem): string | undefined {
  const t = getT()
  if (f.kind === 'number') return p === 'whole' ? t('thread.field.error.whole') : p === 'range' ? rangeError(f) : undefined
  if (f.kind !== 'text') return undefined
  if (p === 'format' && f.format) return t(FORMAT_ERROR[f.format])
  if (p === 'short') return t('thread.field.error.short', { count: f.minLength ?? 0 })
  return p === 'long' ? t('thread.field.error.long', { count: f.maxLength ?? 0 }) : undefined
}

function Entry({ f, value, set, bad }: ControlProps<Kind<'text'> | Kind<'number'>>) {
  const numeric = f.kind === 'number'
  const text = value === undefined ? '' : String(value)
  const limit = numeric
    ? numberRange(f.minimum, f.maximum)
    : f.maxLength !== undefined
      ? `${text.length} / ${f.maxLength}`
      : undefined
  return (
    <div className="dc-row">
      <input
        className={numeric ? 'num' : undefined}
        type={numeric ? 'number' : f.format ? INPUT_TYPE[f.format] : 'text'}
        {...(numeric ? { min: f.minimum, max: f.maximum, step: f.integer ? 1 : 'any' } : {})}
        aria-label={f.label}
        aria-invalid={bad || undefined}
        value={text}
        onChange={(e) => {
          const raw = e.target.value
          set(raw === '' ? undefined : numeric ? Number(raw) : raw)
        }}
      />
      {limit && <span className="lim">{limit}</span>}
    </div>
  )
}

function Choices({ f, value, set }: ControlProps<Kind<'choice'>>) {
  const on = (v: string): boolean => (Array.isArray(value) ? value.includes(v) : value === v)
  const pick = (v: string): void => {
    if (!f.multiple) return set(v)
    const cur = Array.isArray(value) ? value : []
    set(cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v])
  }
  return (
    <div className="dc-chs" role={f.multiple ? 'group' : 'radiogroup'} aria-label={f.label}>
      {f.options.map((o) => (
        <Choice key={o.value} box={f.multiple} on={on(o.value)} onPick={() => pick(o.value)}>
          <Codes text={o.label} />
        </Choice>
      ))}
    </div>
  )
}

function YesNo({ f, value, set }: ControlProps<Kind<'boolean'>>) {
  const t = useT()
  return (
    <div className="seg" role="radiogroup" aria-label={f.label}>
      {[true, false].map((b) => (
        <button
          type="button"
          key={String(b)}
          role="radio"
          aria-checked={value === b}
          className={value === b ? 'on' : undefined}
          onClick={() => set(b)}
        >
          {t(b ? 'thread.field.yes' : 'thread.field.no')}
        </button>
      ))}
    </div>
  )
}

function Control(p: ControlProps<ElicitationField>) {
  const { f } = p
  if (f.kind === 'choice') return <Choices {...p} f={f} />
  if (f.kind === 'boolean') return <YesNo {...p} f={f} />
  return <Entry {...p} f={f} />
}

export function Field({
  f,
  value,
  set,
  error
}: Omit<ControlProps<ElicitationField>, 'bad'> & { error: string | undefined }) {
  const t = useT()
  return (
    <div className={`dc-f${error ? ' bad' : ''}`}>
      <span className="dc-t">
        <Codes text={f.label} />
        {!f.required && <span className="opt">{t('thread.field.optional')}</span>}
      </span>
      {f.description && (
        <span className="dc-hint">
          <Codes text={f.description} />
        </span>
      )}
      <Control f={f} value={value} set={set} bad={!!error} />
      {error && <span className="err el-err">{error}</span>}
    </div>
  )
}
