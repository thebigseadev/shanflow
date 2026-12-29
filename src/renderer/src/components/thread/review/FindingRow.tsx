// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { CodeReviewFinding, CodeReviewStatus } from '@shared/protocol'
import { findingPlace, PRIORITY_WORDS } from '@shared/code-review'
import { activateProps, type ActivateEvent } from '../../lib/activate'
import { openAtRef, openFileFromEvent } from '../../lib/openFile'
import { leafName } from '../../lib/uniqueSuffix'
import { FileMenu } from '../prose/FileMenu'
import { useFileMenu } from '../prose/useFileMenu'
import { useThreadSession } from '../thread-engine'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../../i18n'

type Place = Pick<CodeReviewFinding, 'file' | 'line' | 'endLine'>
export type RowFinding = Place & Pick<CodeReviewFinding, 'title' | 'priority'> & { status: CodeReviewStatus }

const ROW_CLASS: Record<CodeReviewStatus, string> = {
  open: 'open',
  skipped: 'open',
  fixing: 'fixing',
  fixed: 'fixed',
  no_change_needed: 'nochange'
}
const NOTE: Partial<Record<CodeReviewStatus, MessageKey>> = {
  skipped: 'thread.review.skipped',
  no_change_needed: 'thread.review.noChange'
}

export function FindingMark({ status }: { status: CodeReviewStatus }) {
  return (
    <svg className="cr-mk" viewBox="0 0 12 12" fill="none" strokeWidth={1.5} aria-hidden="true">
      <circle cx="6" cy="6" r="4.6" />
      {status === 'fixing' && <path d="M6 3.6V6l1.6 1.1" />}
      {status === 'fixed' && <path d="M3.8 6.1l1.5 1.5 2.9-3" />}
      {status === 'no_change_needed' && <path d="M4 6h4" />}
    </svg>
  )
}

export function FindingLink({ place, away }: { place: Place; away?: string | undefined }) {
  const sessionId = useThreadSession()
  const menu = useFileMenu()
  const open = (e: ActivateEvent): void => {
    if (!away) return openFileFromEvent(e, place.file, place.line)
    void openAtRef({ sessionId, ref: away, path: place.file, line: place.line }, e)
  }
  const end = place.endLine ? `–${place.endLine}` : ''
  return (
    <>
      <span
        className="cr-at"
        {...activateProps(open)}
        data-tip={findingPlace(place)}
        onContextMenu={menu.onContextMenu}
      >
        {`${leafName(place.file)}:${place.line}${end}`}
      </span>
      {menu.pos && <FileMenu path={place.file} line={place.line} pos={menu.pos} onClose={menu.close} />}
    </>
  )
}

export function FindingRow({
  item,
  away,
  open,
  onToggle,
  children
}: {
  item: RowFinding
  away?: string | undefined
  open?: boolean
  onToggle?: () => void
  children?: ReactNode
}) {
  const t = useT()
  const note = NOTE[item.status]
  return (
    <>
      <div
        className={`cr-row ${ROW_CLASS[item.status]}`}
        {...(onToggle && { ...activateProps(onToggle, 'button'), 'aria-expanded': !!open })}
      >
        <FindingMark status={item.status} />
        <span className="cr-t">
          {item.priority !== undefined && (
            <span className={`cr-p${item.priority === 0 ? ' p0' : ''}`}>{PRIORITY_WORDS[item.priority]}</span>
          )}
          <span className="cr-tx">
            <span className="cr-tt">{item.title}</span>
            {note && <span className="cr-st"> · {t(note)}</span>}
          </span>
        </span>
        <FindingLink place={item} away={away} />
      </div>
      {open && children}
    </>
  )
}
