// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { VcsState } from '@shared/protocol'
import { CommitDock } from '../../review/CommitDock'
import { useOpenRequestRead } from '../requests/useOpenRequestRead'
import type { CommitVM } from './reviewVm'

export function CommitFoot({ cv, vcs }: { cv: CommitVM; vcs: VcsState }): React.JSX.Element {
  const { request } = useOpenRequestRead(cv.activeId, cv.dockOpen && (cv.prOpen || cv.lastCommit != null), cv.createdRequests)
  return (
    <CommitDock
      request={request}
      fileCount={cv.workingFiles.length}
      includedCount={cv.selectedPaths.length}
      hasRemote={vcs.remote}
      gh={vcs.gh}
      gitlab={vcs.gitlab}
      branch={vcs.branch}
      prBase={cv.worktree?.base}
      branches={cv.branches}
      participants={cv.participants}
      unpushed={vcs.unpushed}
      unpushedCount={vcs.unpushed.length}
      turnRunning={cv.turnRunning}
      open={cv.dockOpen}
      setOpen={cv.openDock}
      prOpen={cv.prOpen}
      setPrOpen={cv.setPrOpen}
      message={cv.message}
      setMessage={cv.setMessage}
      onDraft={cv.onDraft}
      onCommit={cv.onCommit}
      onCreatePr={cv.doCreatePr}
      onLoadBranches={cv.loadBranches}
      onLoadParticipants={cv.loadParticipants}
      onGeneratePr={cv.generatePr}
      draftBusy={cv.draftBusy}
      commitBusy={cv.commitBusy}
      prBusy={cv.prBusy}
      prDraftBusy={cv.prDraftBusy}
      flash={cv.commitFlash}
      error={cv.commitError}
      lastCommit={cv.lastCommit}
      newSinceOpen={cv.newSinceCommitOpen}
      onRefresh={cv.refreshCommitDock}
      buildNote={cv.buildNote}
      pushOpen={cv.pushOpen}
      setPushOpen={cv.setPushOpen}
      push={cv.push}
    />
  )
}
