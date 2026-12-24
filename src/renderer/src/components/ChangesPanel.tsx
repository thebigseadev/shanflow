// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useEffect, useState } from 'react'
import { useStore } from '../store'
import { ChangesBrowser } from './changes/ChangesBrowser'
import { TreeRowMenu, type TreeMenuTarget } from '../fileviewer/TreeRowMenu'
import { DockHead } from './review/DockHead'
import type { DockHeadVM } from './review/reviewVm'
import { RecapRow } from './changes/RecapRow'
import { PanelIntegrate } from './changes/PanelIntegrate'
import { IntegrateMenu } from './changes/IntegrateMenu'
import { ListPrReceipt } from './changes/ListPrReceipt'
import { HistoryMaster } from './changes/HistoryMaster'
import { CommitScope, commitFileOnScreen } from './changes/CommitScope'
import { useChangesDockVm, type ChangesDockVM } from './changes/useChangesDockVm'
import { changesTreeView } from './changes/changesView'
import { useLastTurnFrame } from './changes/lastTurn'
import { PushAskConfirm } from './changes/PushAskConfirm'
import { PushFailure } from './changes/push/PushFailure'
import type { ReviewScope } from './changes/ScopeChip'
import type { CommitPick } from './changes/ChangesTreeRows'
import { sessionRoot, type RecapMode, type VcsState } from '@shared/protocol'
import { CodeReviewDoor } from './changes/CodeReviewDoor'
import { useLatestFindings, type LatestFindings } from './review/findings/useFindingsView'
import { shownDiff } from '../review/history/historyModel'
import { useCommitDock } from './review/useCommitDock'
import { CommitFoot } from './review/CommitFoot'
import { useT } from '../i18n'
import { useListStop } from './lib/placement/ListStop'

function PanelHead({ rx }: { rx: DockHeadVM }): React.JSX.Element | null {
  return rx.changes?.isGit || rx.worktree != null ? <DockHead rx={rx} /> : null
}

function useFacetCommitPick(
  activeId: string | null,
  branchScoped: boolean,
  vcs: VcsState | null
): CommitPick | null {
  const commitOpen = useStore((s) => s.reviewVcs.commitOpen)
  const included = useStore((s) => s.reviewVcs.included)
  const toggle = useStore((s) => s.toggleReviewInclude)
  const exclude = useStore((s) => s.excludeReviewFiles)
  const setAll = useStore((s) => s.setAllReviewIncluded)
  const track = useStore((s) => s.trackReviewFiles)
  if (!commitOpen || branchScoped || !vcs?.git) return null
  return {
    included,
    onToggle: toggle,
    exclude,
    setAll,
    onTrack: (p) => {
      if (activeId) void track(activeId, [p])
    }
  }
}

function FacetRowMenu(props: {
  menu: TreeMenuTarget | null
  onClose: () => void
}): React.JSX.Element | null {
  const activeId = useStore((s) => s.activeId)
  const session = useStore((s) => s.sessions.find((x) => x.id === s.activeId))
  const ignoreFiles = useStore((s) => s.ignoreReviewFiles)
  const showCommit = useStore((s) => s.showGitCommit)
  if (!props.menu) return null
  return (
    <TreeRowMenu
      menu={props.menu}
      projectPath={session ? sessionRoot(session) : undefined}
      acts={{
        git: true,
        onHistory: (path, c) => {
          if (activeId) showCommit(activeId, c, c.path ?? path)
        },
        onIgnore: (path) => {
          if (activeId) void ignoreFiles(activeId, [path])
        }
      }}
      onClose={props.onClose}
    />
  )
}

function useReaderSaysDone(branchScoped: boolean, beside: boolean): boolean {
  return useStore((s) => beside && s.reviewVcs.committedCount != null) && !branchScoped
}

function EmptyList(props: {
  message: string
  quiet: boolean
  offer: { branch: string; base: string } | null
  onOffer: (base: string) => void
}): React.JSX.Element {
  const { message, quiet, offer, onOffer } = props
  const t = useT()
  return (
    <div className="flist">
      {!quiet && <div className="empty">{message}</div>}
      {offer && (
        <button className="scope-more" onClick={() => onOffer(offer.base)}>
          {t('chrome.changes.showEverything', { branch: offer.branch, base: offer.base })}
        </button>
      )}
    </div>
  )
}

function PanelFoot(props: {
  dock: ChangesDockVM
  activeId: string | null
  listed: boolean
}): React.JSX.Element | null {
  const { dock, activeId, listed } = props
  const t = useT()
  const dirty = !!dock.changes?.files.length
  const onCommit = (): void => dock.openReview('commit')
  const onOpenPr = (): void => dock.openReview('pr')
  if (dock.readOnly) return null
  if (dock.worktree != null && activeId != null)
    return (
      <div className="panel-foot">
        <IntegrateMenu sessionId={activeId} worktree={dock.worktree} vcs={dock.vcs} dirty={dirty} onCommit={onCommit} onOpenPr={onOpenPr} />
      </div>
    )
  if (!listed) return null
  return (
    <PanelIntegrate
      sessionId={activeId}
      vcs={dock.vcs}
      pushBusy={dock.push.busy}
      commitBlocked={dock.branchScoped && !dirty ? t('chrome.changes.nothingToCommit') : undefined}
      onCommit={onCommit}
      onOpenPr={onOpenPr}
      onPush={dock.push.push}
    />
  )
}

function ListCommitFoot({ activeId }: { activeId: string | null }): React.JSX.Element | null {
  const cv = useCommitDock(activeId)
  return cv.vcs?.git ? <CommitFoot cv={cv} vcs={cv.vcs} /> : null
}

function ListFoot(props: {
  sessionId: string | null
  findings: LatestFindings | null
  listed: boolean
  recap: boolean
  onModeChange: (mode: RecapMode) => void
}): React.JSX.Element | null {
  const { sessionId, findings, listed, recap, onModeChange } = props
  if (sessionId == null) return null
  const door = <CodeReviewDoor sessionId={sessionId} findings={findings} listed={listed} />
  if (recap) return <RecapRow sessionId={sessionId} onModeChange={onModeChange} door={door} />
  return (
    <div className="panel-recap crc-foot">
      <div className="crc-row">{door}</div>
    </div>
  )
}

export function ChangesPanel(): React.JSX.Element {
  const activeId = useStore((s) => s.activeId)
  const changesScope = useStore((s) => s.changesScope)
  const clearChangesScope = useStore((s) => s.clearChangesScope)
  const t = useT()
  const saveRecapMode = useStore((s) => s.saveReviewRecapMode)
  const watchSessionChanges = useStore((s) => s.watchSessionChanges)
  const unwatchSessionChanges = useStore((s) => s.unwatchSessionChanges)
  const commitOpen = useStore((s) => s.reviewVcs.commitOpen)
  const beside = !!useListStop()?.beside
  const readerShown = useStore((s) => beside || s.reviewFull)
  const readingPath = useStore((s) => (readerShown || s.reviewDocked ? s.reviewReadingPath : null))
  const tmOn = useStore((s) => s.tmOn)
  const [treeMenu, setTreeMenu] = useState<TreeMenuTarget | null>(null)
  const findings = useLatestFindings(activeId)

  const dock = useChangesDockVm(activeId)
  const { worktree, changes, branchScoped, revScope } = dock
  const readerSaysDone = useReaderSaysDone(branchScoped, beside)
  const commit = useFacetCommitPick(activeId, branchScoped, dock.vcs)
  const setRevScope = (sc: ReviewScope): void => {
    clearChangesScope()
    dock.setRevScope(sc)
  }
  const { lastTurn, turnScoped, scopeToLastTurn } = useLastTurnFrame(activeId, branchScoped, setRevScope)
  const commitBoxOpen = commitOpen && !branchScoped

  useEffect(() => {
    if (!activeId) return
    watchSessionChanges(activeId)
    return () => unwatchSessionChanges(activeId)
  }, [activeId, watchSessionChanges, unwatchSessionChanges])

  const { files, hiddenByScope, emptyMessage, offer } = changesTreeView({
    dockFiles: dock.files,
    changesScope,
    activeId,
    branchScoped,
    changes,
    revScope,
    branchChanges: dock.branchChanges,
    worktree
  }, t)

  const pushAsk = (
    <Fragment key="push-ask">
      <PushAskConfirm sessionId={activeId} busy={dock.push.busy} onPush={dock.push.push} />
      {dock.push.failure && (
        <div className="pi-fail">
          <PushFailure flow={dock.push} />
        </div>
      )}
    </Fragment>
  )
  if (tmOn)
    return (
      <>
        <HistoryMaster />
        {pushAsk}
      </>
    )

  const head = <PanelHead rx={{ ...dock, setRevScope, lastTurn, turnScoped, scopeToLastTurn }} />
  if (dock.history.state?.shown)
    return (
      <>
        {head}
        <CommitScope
          history={dock.history}
          selectedPath={readerShown ? commitFileOnScreen(dock.history) : undefined}
          onRowContext={setTreeMenu}
          marks={findings?.marks}
        />
        <FacetRowMenu menu={treeMenu} onClose={() => setTreeMenu(null)} />
        <ListFoot
          sessionId={activeId}
          findings={findings}
          listed={(shownDiff(dock.history.state)?.files.length ?? 0) > 0}
          recap={false}
          onModeChange={saveRecapMode}
        />
        {pushAsk}
      </>
    )

  return (
    <>
      {head}
      {files.length === 0 ? (
        <EmptyList
          message={emptyMessage}
          quiet={readerSaysDone}
          offer={offer}
          onOffer={(base) => setRevScope({ kind: 'branch', base })}
        />
      ) : (
        <ChangesBrowser
          files={files}
          selectedPath={readingPath ?? undefined}
          onSelect={(f) => dock.openReview({ file: f.path })}
          commit={commit}
          onRowContext={setTreeMenu}
          marks={findings?.marks}
        />
      )}
      <FacetRowMenu menu={treeMenu} onClose={() => setTreeMenu(null)} />
      {hiddenByScope > 0 && (
        <button className="scope-more" onClick={clearChangesScope} data-tip={t('chrome.changes.scopedTip')}>
          {t('chrome.changes.moreChanged', { n: hiddenByScope })}
        </button>
      )}
      {commitBoxOpen ? (
        <ListCommitFoot activeId={activeId} />
      ) : (
        <>
          <ListPrReceipt />
          <ListFoot
            sessionId={activeId}
            findings={findings}
            listed={files.length > 0}
            recap={!branchScoped && files.length > 0}
            onModeChange={saveRecapMode}
          />
          <PanelFoot dock={dock} activeId={activeId} listed={files.length > 0} />
        </>
      )}
      {pushAsk}
    </>
  )
}
