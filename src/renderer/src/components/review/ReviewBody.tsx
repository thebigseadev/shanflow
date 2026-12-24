// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, type MutableRefObject } from 'react'
import type { FileChange } from '@shared/protocol'
import { ChangesBrowser } from '../changes/ChangesBrowser'
import type { CommitPick } from '../changes/ChangesTreeRows'
import { PrReceipt } from '../changes/PrReceipt'
import { RecapRow } from '../changes/RecapRow'
import { DockHead } from './DockHead'
import { DiffPane } from '../../review/DiffPane'
import { CommitFoot } from './CommitFoot'
import { TimeMachine } from '../../review/tm/TimeMachine'
import { HistoryBody } from '../../review/history/HistoryBody'
import type { SideTitle } from '../../review/reader/ReaderBar'
import { fileSteps } from '../../review/reader/fileSteps'
import { type ReviewVM } from './reviewVm'
import { useTextAtRef } from '../../review/useTextAtRef'
import { offBranch, type CommitReceipt } from './reviewLogic'
import { useT, type T } from '../../i18n'
import { richT } from '../../i18n/rich'
import { useWindowListToggle } from './useWindowListToggle'
import { ListEdge } from '../lib/placement/ListStop'
import type { ListWidth } from '../lib/placement/listRange'

export function ReviewBody({
  rx,
  dock = false,
  listBeside = false,
  openRef
}: {
  rx: ReviewVM
  dock?: boolean
  listBeside?: boolean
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
  const win = useWindowListToggle(rx, dock, commitPick(rx))
  const past = pastBody(rx, dock)
  if (past) return past
  const { alone, receipt, blank } = bodyState(rx)
  if (blank != null) return <BlankBody rx={rx} dock={dock} line={blank} />
  return (
    <>
      <span className="vh" role="status" aria-live="polite">
        {notice}
      </span>
      <div className={bodyClass({ dock, done: !!receipt })}>
        {receipt ? (
          <CommitDone receipt={receipt} />
        ) : (
        <>
        {win.showList && <WindowList rx={rx} box={box} lead={win.listLead} list={win.stop.list} />}
        {win.slide}
        {activeId != null && (alone ?? (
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
            ownHead={!dock}
            lead={win.itemLead}
            openRef={openRef}
            findings={rx.findings}
          />
        ))}
        </>
        )}
        {win.probe}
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

function WindowList({ rx, box, lead, list }: { rx: ReviewVM; box: React.ReactNode; lead: React.ReactNode; list: ListWidth }): React.JSX.Element {
  const ref = useRef<HTMLElement>(null)
  return (
    <aside className="rev-files" ref={ref}>
      <DockHead rx={rx} lead={lead} />
      <ChangesBrowser files={rx.files} selectedPath={rx.selected?.path} onSelect={rx.selectFile} commit={commitPick(rx)} />
      <PrReceipt request={rx.prReceipt} />
      {!rx.branchScoped && !rx.dockOpen && rx.activeId != null && (
        <RecapRow sessionId={rx.activeId} onModeChange={rx.saveRecapMode} />
      )}
      {box}
      <ListEdge list={list} box={() => ref.current} />
    </aside>
  )
}

function bodyState(rx: ReviewVM): { alone: React.ReactNode; receipt: CommitReceipt | null; blank: string | null } {
  const alone = rx.findings?.alone
  if (alone) return { alone, receipt: null, blank: null }
  return { alone, receipt: rx.committed, blank: rx.committed == null ? rx.emptyLine : null }
}

function BlankBody({ rx, dock, line }: { rx: ReviewVM; dock: boolean; line: string }): React.JSX.Element {
  return (
    <div className="rev-body">
      {!dock && (
        <aside className="rev-files">
          <DockHead rx={rx} />
        </aside>
      )}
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

function pastBody(rx: ReviewVM, dock: boolean): React.JSX.Element | null {
  if (rx.history?.state?.shown && !dock) return <HistoryBody rx={rx} history={rx.history} />
  if (!rx.tmOn || rx.activeId == null) return null
  const prefs = {
    layout: rx.layout,
    mdView: rx.mdView,
    opts: rx.readerOpts,
    onLayout: rx.setLayoutPersist,
    onMdView: rx.setMdViewPersist,
    onOpt: rx.toggleReaderOpt
  }
  return <TimeMachine sessionId={rx.activeId} prefs={prefs} onExit={rx.toggleTm} />
}

function bodyClass(s: { dock: boolean; done: boolean }): string {
  return !s.done && s.dock ? 'rev-body md-pane' : 'rev-body'
}

function commitPick(rx: ReviewVM): CommitPick | null {
  if (rx.branchScoped || !rx.vcs?.git || !rx.dockOpen) return null
  return {
    included: rx.included,
    onToggle: rx.toggleInclude,
    exclude: rx.excludeFiles,
    setAll: rx.setAllIncluded,
    onTrack: (p) => rx.trackFiles([p])
  }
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
