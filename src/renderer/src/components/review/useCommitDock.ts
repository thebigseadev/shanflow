// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useState } from 'react'
import type { PrDraft } from '@shared/protocol'
import { useStore } from '../../store'
import { sessionStatus } from '../../store/session-status'
import { prReceiptOf } from '../../store/slices/review-vcs'
import { usePushFlow } from '../changes/push/usePushFlow'
import { commitReceipt, computeBuildNote } from './reviewLogic'
import type { CommitVM } from './reviewVm'

export function useCommitDock(activeId: string | null): CommitVM {
  const changes = useStore((s) => (activeId ? s.changes[activeId] : undefined))
  const status = useStore((s) => (activeId ? sessionStatus(s, activeId) : undefined))
  const worktree = useStore((s) => s.sessions.find((x) => x.id === activeId)?.worktree ?? null)
  const rv = useStore((s) => s.reviewVcs)
  const prReceipt = useStore(prReceiptOf)
  const createdRequests = useStore((s) => s.createdRequests)
  const setMessage = useStore((s) => s.setReviewMessage)
  const [pushOpen, setPushOpen] = useState(false)
  const dockOpen = rv.commitOpen

  useEffect(() => useStore.getState().claimReviewVcs(activeId), [activeId])

  const known = rv.vcs != null
  useEffect(() => {
    if (!activeId || (status === 'running' && known)) return
    void useStore.getState().probeReviewVcs(activeId)
  }, [activeId, status, known])

  useEffect(() => {
    useStore.getState().reconcileReviewIncluded((changes?.files ?? []).map((f) => f.path))
  }, [changes])

  useEffect(() => {
    if (!dockOpen || !activeId) return
    useStore.getState().updateNewSinceCommit(activeId)
  }, [changes, dockOpen])

  const workingFiles = changes?.files ?? []
  const selectedPaths = workingFiles.filter((f) => rv.included.has(f.path)).map((f) => f.path)
  const buildNote = useMemo(() => computeBuildNote(workingFiles, rv.included), [workingFiles, rv.included])

  const push = usePushFlow(activeId, () => {
    if (activeId) void useStore.getState().refreshReviewAfterMutation(activeId)
  })
  const run = (f: (s: ReturnType<typeof useStore.getState>, id: string) => void): void => {
    if (activeId) f(useStore.getState(), activeId)
  }

  return {
    activeId,
    prReceipt,
    createdRequests,
    worktree,
    turnRunning: status === 'running',
    vcs: rv.vcs,
    pushOpen,
    push,
    included: rv.included,
    dockOpen,
    prOpen: rv.prOpen,
    newSinceCommitOpen: rv.newSinceCommitOpen,
    message: rv.message,
    draftBusy: rv.draftBusy,
    commitBusy: rv.commitBusy,
    prBusy: rv.prBusy,
    prDraftBusy: rv.prDraftBusy,
    commitFlash: rv.commitFlash,
    commitError: rv.commitError,
    lastCommit: commitReceipt(rv.lastCommitCount, rv.vcs, workingFiles.length === 0),
    branches: rv.branches,
    participants: rv.participants,
    workingFiles,
    selectedPaths,
    buildNote,
    setPushOpen,
    setMessage,
    openDock: (open) => {
      if (open) run((s, id) => s.snapshotCommitBaseline(id))
      useStore.getState().setReviewCommitOpen(open)
    },
    setPrOpen: (pr) => useStore.getState().setReviewCommitOpen(true, pr),
    refreshCommitDock: () => run((s, id) => s.snapshotCommitBaseline(id)),
    onDraft: () => run((s, id) => void s.draftReviewCommit(id)),
    onCommit: async (thenPush) => {
      if (!activeId) return
      const { openPush } = await useStore.getState().commitReview(activeId, thenPush)
      if (openPush) setPushOpen(true)
    },
    doCreatePr: (draft: PrDraft) => run((s, id) => void s.createReviewPr(id, draft)),
    loadBranches: () => run((s, id) => void s.loadReviewBranches(id)),
    loadParticipants: () => run((s, id) => void s.loadReviewParticipants(id)),
    generatePr: (base) => (activeId ? useStore.getState().draftReviewPr(activeId, base) : Promise.resolve(null))
  }
}
