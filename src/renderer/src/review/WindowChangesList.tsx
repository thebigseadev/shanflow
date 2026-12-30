// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { SessionWorktree } from '@shared/protocol'
import { TreeRowMenu, type TreeMenuTarget } from '../fileviewer/TreeRowMenu'
import { ChangesBrowser } from '../components/changes/ChangesBrowser'
import type { CommitPick } from '../components/changes/ChangesTreeRows'
import { CodeReviewDoorView } from '../components/changes/CodeReviewDoorView'
import { CommitScope, commitFileOnScreen } from '../components/changes/CommitScope'
import { IntegrateMenuView } from '../components/changes/IntegrateMenuView'
import { ListFoot } from '../components/changes/ListFoot'
import { PanelIntegrateView } from '../components/changes/PanelIntegrateView'
import { PrReceipt } from '../components/changes/PrReceipt'
import { PushAskConfirm } from '../components/changes/PushAskConfirm'
import { PushFailure } from '../components/changes/push/PushFailure'
import { readTargets } from '../components/composer/reviewTargetRows'
import { CommitFoot } from '../components/review/CommitFoot'
import { DockHead } from '../components/review/DockHead'
import { shownDiff, type HistoryVM } from './history/historyModel'
import type { WindowVM } from './windowVm'
import { useT } from '../i18n'

function commitPick(rx: WindowVM): CommitPick | null {
  if (rx.branchScoped || !rx.vcs?.git || !rx.dockOpen) return null
  return {
    included: rx.included,
    onToggle: rx.toggleInclude,
    exclude: rx.excludeFiles,
    setAll: rx.setAllIncluded,
    onTrack: (p) => rx.trackFiles([p])
  }
}

function Door({ rx, listed }: { rx: WindowVM; listed: boolean }): React.JSX.Element {
  const id = rx.activeId!
  return (
    <CodeReviewDoorView
      busy={false}
      found={0}
      listed={listed}
      files={rx.workingFiles.length}
      history={rx.history}
      loadTargets={() => readTargets(id, { branches: window.api.listBranches(id), current: Promise.resolve(rx.vcs?.branch ?? null) })}
      onReview={rx.codeReview}
    />
  )
}

function IntegrateFoot({ rx, worktree }: { rx: WindowVM; worktree: SessionWorktree }): React.JSX.Element {
  return (
    <div className="panel-foot">
      <IntegrateMenuView
        sessionId={rx.activeId!}
        worktree={worktree}
        vcs={rx.vcs}
        dirty={rx.workingFiles.length > 0}
        turnRunning={rx.turnRunning}
        onCommit={() => rx.openCommit(false)}
        onOpenPr={() => rx.openCommit(true)}
        onReadBranch={(base) => rx.setRevScope({ kind: 'branch', base })}
        onWorkingChanges={() => rx.setRevScope({ kind: 'working' })}
      />
    </div>
  )
}

function CommitRow({ rx }: { rx: WindowVM }): React.JSX.Element | null {
  const t = useT()
  if (rx.readOnly) return null
  if (rx.worktree) return <IntegrateFoot rx={rx} worktree={rx.worktree} />
  if (rx.files.length === 0) return null
  return (
    <PanelIntegrateView
      sessionId={rx.activeId}
      vcs={rx.vcs}
      pushBusy={rx.push.busy}
      commitBlocked={rx.branchScoped && rx.workingFiles.length === 0 ? t('chrome.changes.nothingToCommit') : undefined}
      onCommit={() => rx.openCommit(false)}
      onOpenPr={() => rx.openCommit(true)}
      onPush={rx.push.push}
    />
  )
}

function Feet({ rx }: { rx: WindowVM }): React.JSX.Element {
  if (rx.dockOpen && !rx.branchScoped && rx.vcs?.git) return <CommitFoot cv={rx} vcs={rx.vcs} />
  const listed = rx.files.length > 0
  return (
    <>
      <PrReceipt request={rx.prReceipt} />
      <ListFoot
        sessionId={rx.activeId!}
        door={<Door rx={rx} listed={listed} />}
        recap={!rx.branchScoped && listed}
        onModeChange={rx.saveRecapMode}
      />
      <CommitRow rx={rx} />
      <PushAskConfirm sessionId={rx.activeId} busy={rx.push.busy} onPush={rx.push.push} />
      {rx.push.failure && (
        <div className="pi-fail">
          <PushFailure flow={rx.push} />
        </div>
      )}
    </>
  )
}

const filesOf = (h: HistoryVM): number => shownDiff(h.state)?.files.length ?? 0

export function WindowChangesList({ rx }: { rx: WindowVM }): React.JSX.Element {
  const [menu, setMenu] = useState<TreeMenuTarget | null>(null)
  const { history } = rx
  const rowMenu = menu && (
    <TreeRowMenu
      menu={menu}
      projectPath={rx.root}
      acts={{
        git: true,
        onHistory: (path, c) => history.show(c, c.path ?? path),
        onIgnore: (path) => void window.api.ignoreRootFiles(rx.root, [path])
      }}
      onClose={() => setMenu(null)}
    />
  )
  if (history.state?.shown)
    return (
      <>
        <DockHead rx={rx} />
        <CommitScope history={history} selectedPath={commitFileOnScreen(history)} onRowContext={setMenu} />
        {rowMenu}
        <ListFoot sessionId={rx.activeId!} door={<Door rx={rx} listed={filesOf(history) > 0} />} recap={false} onModeChange={rx.saveRecapMode} />
      </>
    )
  return (
    <>
      {(rx.changes?.isGit || rx.worktree) && <DockHead rx={rx} />}
      {rx.files.length === 0 ? (
        <div className="flist">{!rx.committed && <div className="empty">{rx.emptyLine}</div>}</div>
      ) : (
        <ChangesBrowser files={rx.files} selectedPath={rx.selected?.path} onSelect={rx.selectFile} commit={commitPick(rx)} onRowContext={setMenu} />
      )}
      {rowMenu}
      <Feet rx={rx} />
    </>
  )
}
