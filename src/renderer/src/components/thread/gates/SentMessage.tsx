// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import { useT } from '../../../i18n'
import { useClampOverflow, useFindOpens } from '../../lib/useClampOverflow'
import { MarkdownText } from '../MarkdownText'

interface SentMessageProps {
  title?: string | undefined
  body?: string | undefined
  open: boolean
  onToggle: () => void
}

export function SentMessage({ title, body, open, onToggle }: SentMessageProps) {
  return (
    <div className="sent-msg">
      {title && <div className="sent-title">{title}</div>}
      {body && <SentBody body={body} open={open} onToggle={onToggle} />}
    </div>
  )
}

function SentBody({ body, open, onToggle }: { body: string; open: boolean; onToggle: () => void }) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const overflows = useClampOverflow(ref, body)
  useFindOpens(ref, onToggle)
  return (
    <>
      <div ref={ref} className={open ? 'sent-body' : 'sent-body clamped'}>
        <MarkdownText text={body} />
      </div>
      {overflows && (
        <button type="button" className="sent-more" aria-expanded={open} onClick={onToggle}>
          {t(open ? 'common.showLess' : 'common.showMore')}
        </button>
      )}
    </>
  )
}
