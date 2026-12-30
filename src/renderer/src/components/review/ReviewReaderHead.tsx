// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, type MutableRefObject } from 'react'
import { SurfaceHead } from '../lib/placement/SurfaceHead'
import type { PlacementMode } from '../lib/placement/mode'
import { FileActs, FileIdent } from '../../review/reader/ReaderBar'
import { REVIEW_RUNGS } from './placement'
import { fileSteps } from '../../review/reader/fileSteps'
import type { ReviewVM } from './reviewVm'
import { UnlistedIdent } from './findings/UnlistedIdent'
import { useT } from '../../i18n'

export function useFileHead(rx: ReviewVM, historyOn: boolean): {
  title: React.ReactNode
  fileActs: React.ReactNode
  openRef: MutableRefObject<(() => void) | null>
} {
  const t = useT()
  const openRef = useRef<(() => void) | null>(null)
  const past = rx.tmOn || historyOn
  const f = past ? undefined : rx.selected
  const unlisted = past ? null : rx.unlisted
  if (unlisted) {
    const line = rx.findings?.items.find((x) => x.id === rx.findings?.curId)?.line ?? 1
    return {
      title: <UnlistedIdent path={unlisted} />,
      fileActs: <FileActs onOpen={rx.openFile ? () => rx.openFile!(unlisted, line) : undefined} />,
      openRef
    }
  }
  if (!f) return { title: rx.tmOn ? t('review.window.history') : t('review.window.changes'), fileActs: null, openRef }
  return {
    title: <FileIdent file={f} />,
    fileActs: (
      <FileActs
        onOpen={rx.openFile && f.changeType !== 'D' ? () => openRef.current?.() : undefined}
        files={fileSteps(rx.files, f, rx.selectFile).step}
      />
    ),
    openRef
  }
}

export function ReviewReaderHead({
  title,
  maximize,
  placement,
  onPlacement,
  onBack,
  lead,
  onClose,
  closeTitle,
  fileActs
}: {
  title: React.ReactNode
  fileActs?: React.ReactNode
  maximize?: React.ReactNode
  placement: PlacementMode
  onPlacement: (m: PlacementMode) => void
  onBack?: (() => void) | undefined
  lead?: React.ReactNode
  onClose?: () => void
  closeTitle?: string
}): React.JSX.Element {
  const t = useT()
  return (
    <SurfaceHead
      dock
      title={<span className="rev-head-title">{title}</span>}
      lead={lead}
      {...(onBack ? { back: { label: t('review.window.changes'), title: t('review.changes.backToList'), onClick: onBack } } : {})}
      meta={fileActs ? <span className="rev-head-acts">{fileActs}</span> : undefined}
      actions={maximize}
      placement={placement}
      allowedModes={REVIEW_RUNGS}
      onPlacement={onPlacement}
      switcherLabel={t('review.changes.placement')}
      {...(onClose ? { onClose, closeTitle } : {})}
    />
  )
}
