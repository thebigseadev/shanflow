// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useConfirmKeys } from '../lib/overlay/useConfirmKeys'
import { onEscape } from '../lib/overlay/escape'
import { FactDot } from '../lib/FactDot'
import { useT } from '../../i18n'
import { Button, type ButtonVariant } from '../controls'

export type Fact = readonly [count: number, what: React.ReactNode] | string

export const factsLine = (facts: readonly Fact[]): React.ReactNode =>
  facts.map((f, i) => (
    <Fragment key={i}>
      {i > 0 && <FactDot />}
      {typeof f === 'string' ? (
        i === 0 ? f.charAt(0).toUpperCase() + f.slice(1) : f
      ) : (
        <>
          <b>{f[0]}</b> {f[1]}
        </>
      )}
    </Fragment>
  ))

export interface SheetAction {
  label: string
  title?: string
  run: () => void
}

export function ConfirmSheet({
  label,
  mark,
  head,
  aside,
  body,
  safe,
  danger,
  after,
  className,
  onClose
}: {
  label: string
  mark?: React.ReactNode
  head: React.ReactNode
  aside?: React.ReactNode
  body?: React.ReactNode
  safe?: SheetAction
  danger?: SheetAction
  after?: React.ReactNode
  className?: string
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const factsId = useId()
  const t = useT()
  useConfirmKeys(ref, true)
  const button = (a: SheetAction, variant: ButtonVariant) => (
    <Button
      variant={variant}
      tip={a.title}
      onClick={() => {
        onClose()
        a.run()
      }}
    >
      {a.label}
    </Button>
  )

  return createPortal(
    <div
      className="exit-scrim"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={ref}
        className={className ? `sheet ${className}` : 'sheet'}
        role="alertdialog"
        aria-modal="true"
        aria-label={label}
        aria-describedby={body ? factsId : undefined}
        tabIndex={-1}
        onKeyDown={onEscape(onClose)}
      >
        <div className="sheet-head">
          {mark}
          <b>{head}</b>
          {aside}
        </div>
        {body && (
          <div className="sheet-body" id={factsId}>
            {body}
          </div>
        )}
        <div className="sheet-actions">
          {safe && button(safe, 'primary')}
          <Button variant={safe ? 'secondary' : 'default'} keys={{ key: 'Escape' }} autoFocus onClick={onClose}>
            {t('common.cancel')}
          </Button>
          {danger && button(danger, 'danger')}
          {after}
        </div>
      </div>
    </div>,
    document.body
  )
}
