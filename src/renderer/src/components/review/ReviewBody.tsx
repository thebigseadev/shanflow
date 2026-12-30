// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MutableRefObject } from 'react'
import type { FileChange } from '@shared/protocol'
import { PrReceipt } from '../changes/PrReceipt'
import { DiffPane } from '../../review/DiffPane'
import { CommitFoot } from './CommitFoot'
import type { SideTitle } from '../../review/reader/ReaderBar'
import { fileSteps } from '../../review/reader/fileSteps'
import { type ReviewVM } from './reviewVm'
import { useTextAtRef } from '../../review/useTextAtRef'
import { offBranch, type CommitReceipt } from './reviewLogic'
import { useT, type T } from '../../i18n'
import { richT } from '../../i18n/rich'

export function ReviewBody({
  rx,
  listBeside,
  openRef
}: {
  rx: ReviewVM
  listBeside: boolean
  openRef?: MutableRefObject<(() => void) | null> | undefined
}): React.JSX.Element {
  const {
    activeId,
    layout,
    setLayoutPersist,
    files,
    selected,
    selectFile,
    branchScoped,
    vcs,
    mdView,
    ignore,
    readerOpts,
    toggleReaderOpt,
    setMdViewPersist,
    setIgnorePersist,
    notice
  } = rx

  const t = useT()
  const source = useReaderSource(rx)
  const steps = fileSteps(files, selected, selectFile)

  const box = !branchScoped && vcs?.git ? <CommitFoot cv={rx} vcs={vcs} /> : null
  const { alone, receipt, blank } = bodyState(rx)
  if (blank != null) return <BlankBody line={blank} />
  return (
    <>
      <span className="vh" role="status" aria-live="polite">
        {notice}
      </span>
      <div className={receipt ? 'rev-body' : 'rev-body md-pane'}>
        {receipt ? (
          <CommitDone receipt={receipt} />
        ) : (
          activeId != null && (alone ?? (
          <DiffPane
            sessionId={source.sessionId}
            fullText={source.fullText}
            selected={selected}
            layout={layout}
            mdView={mdView}
            ignore={ignore}
            opts={readerOpts}
            onLayout={setLayoutPersist}
            onMdView={setMdViewPersist}
            onIgnore={setIgnorePersist}
            onOpt={toggleReaderOpt}
            fileNav={steps.nav}
            files={steps.step}
            startAt={rx.startAt}
            titles={sideTitles(rx, t)}
            openFile={rx.openFile}
            srcCommit={vcs?.head}
            openRef={openRef}
            findings={rx.findings}
          />
          ))
        )}
      </div>
      {}
      {!!receipt && !listBeside && (
        <>
          <PrReceipt request={rx.prReceipt} />
          {box}
        </>
      )}
    </>
  )
}

function bodyState(rx: ReviewVM): { alone: React.ReactNode; receipt: CommitReceipt | null; blank: string | null } {
  const alone = rx.findings?.alone
  if (alone) return { alone, receipt: null, blank: null }
  return { alone, receipt: rx.committed, blank: rx.committed == null ? rx.emptyLine : null }
}

function BlankBody({ line }: { line: string }): React.JSX.Element {
  return (
    <div className="rev-body">
      <div className="changes-blank">
        <div className="box">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4}>
            <path d="M4 2.5h5.5L13 6v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" />
            <path d="M9 2.5V6h4" />
          </svg>
          <p className="review-empty">{line}</p>
        </div>
      </div>
    </div>
  )
}

const foldsWithText = (f: FileChange | undefined): boolean => !!f && !f.binary && (f.changeType === 'M' || f.changeType === 'R')

function useReaderSource(rx: ReviewVM): { sessionId: string | null; fullText: string | null | undefined } {
  const away = offBranch(rx.revScope)
  const text = useTextAtRef(rx.activeId, away, foldsWithText(rx.selected) ? rx.selected?.path : undefined)
  return away ? { sessionId: null, fullText: text ?? null } : { sessionId: rx.activeId, fullText: undefined }
}

function sideTitles(rx: ReviewVM, t: T): SideTitle {
  const away = offBranch(rx.revScope)
  const ref = rx.branchScoped ? rx.branchChanges?.mergeBase?.slice(0, 7) : rx.vcs?.head
  const named = rx.branchChanges?.base ?? t('review.side.base')
  const base = away ? named : rx.branchScoped ? t('review.side.mergeBase', { base: named }) : 'HEAD'
  return {
    base: (
      <>
        <span>{base}</span>
        {ref && <span className="ref">{ref}</span>}
      </>
    ),
    current: <span className="now">{away ?? t('review.side.current')}</span>
  }
}

function CommitDone({ receipt }: { receipt: CommitReceipt }): React.JSX.Element {
  const t = useT()
  return (
    <div className="commit-done">
      <div className="box">
        <b>{t('review.commitDock.nothing')}</b>
        {receipt.sha && <span>{richT(t, 'review.done.savedIn', { sha: <code>{receipt.sha}</code> })}</span>}
      </div>
    </div>
  )
}
