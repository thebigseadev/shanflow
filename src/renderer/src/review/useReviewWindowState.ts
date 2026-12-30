// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLocalHistory } from './history/useLocalHistory'
import type { HistoryVM } from './history/historyModel'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BranchChanges, BranchInfo, CommitCarry, CreatedRequest, FileChange, PrDraft, PrParticipant, ReviewChanges, VcsState } from '@shared/protocol'
import { type ReviewScope } from '../components/changes/ScopeChip'
import type { ReviewVM } from '../components/review/reviewVm'
import { windowDoors, type WindowVM } from './windowVm'
import {
  commitReceipt,
  computeBuildNote,
  offBranch,
  receiptLine,
  reconcileIncluded,
  reviewEmptyLine
} from '../components/review/reviewLogic'
import { reconcileSummary } from '../components/changes/reconcileSummary'
import { useKeyRouter } from '../shortcuts/useKeyRouter'
import { REVIEW_BINDINGS, reviewEscape } from '../shortcuts/window-bindings'
import { trace } from '../components/lib/trace'
import { usePushFlow } from '../components/changes/push/usePushFlow'
import { useT, type T } from '../i18n'

const log = trace('review')
const vcsLog = trace('vcs')

const receiptWhile = (left: boolean, count: number | null, vcs: VcsState | null, t: T): string | null =>
  count != null && left ? receiptLine(count, vcs?.head, t) : null

const boundTo = (p: ReviewChanges | null): Pick<WindowVM, 'root' | 'sessionTitle'> => ({ root: p?.root ?? '', sessionTitle: p?.sessionTitle ?? '' })

export function useReviewWindowState(): WindowVM {
  const t = useT()
  const [payload, setPayload] = useState<ReviewChanges | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [layout, setLayout] = useState<ReviewVM['layout']>('unified')
  const [scope, setScope] = useState<ReviewVM['scope']>('changes')
  const [mdView, setMdView] = useState<ReviewVM['mdView']>('code')
  const [ignore, setIgnore] = useState<ReviewVM['ignore']>('none')
  const [readerOpts, setReaderOpts] = useState<ReviewVM['readerOpts']>({ wrap: false, syncScroll: true, collapse: true })
  const toggleReaderOpt = (k: keyof ReviewVM['readerOpts']): void =>
    setReaderOpts((o) => ({ ...o, [k]: !o[k] }))
  const [pushOpen, setPushOpen] = useState(false)
  const [included, setIncluded] = useState<Set<string>>(new Set())
  const [knownPaths, setKnownPaths] = useState<Set<string>>(new Set())
  const [receiptCount, setReceiptCount] = useState<number | null>(null)
  const curationRef = useRef({ included, knownPaths })
  curationRef.current = { included, knownPaths }
  const [dockOpen, setDockOpen] = useState(false)
  const [prOpen, setPrOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [draftBusy, setDraftBusy] = useState(false)
  const [commitBusy, setCommitBusy] = useState(false)
  const [prBusy, setPrBusy] = useState(false)
  const [prDraftBusy, setPrDraftBusy] = useState(false)
  const [branches, setBranches] = useState<BranchInfo[] | null>(null)
  const [participants, setParticipants] = useState<PrParticipant[] | null>(null)
  const [prReceipt, setPrReceipt] = useState<CreatedRequest | null>(null)
  const [commitError, setCommitError] = useState<string | null>(null)
  const [committedCount, setCommittedCount] = useState<number | null>(null)
  const [lastCommitCount, setLastCommitCount] = useState<number | null>(null)
  const [tmOn, setTmOn] = useState(false)
  const [revScope, setRevScope] = useState<ReviewScope>({ kind: 'working' })
  const [branchChanges, setBranchChanges] = useState<BranchChanges | null>(null)
  const [commitBaseline, setCommitBaseline] = useState<Set<string>>(new Set())
  const [newSinceCommitOpen, setNewSinceCommitOpen] = useState(0)

  const sessionId = payload?.sessionId ?? null
  const summary = payload?.summary ?? null
  const vcs = payload?.vcs ?? null
  const turnRunning = payload?.turnRunning ?? false
  const worktree = payload?.worktree ?? null
  const push = usePushFlow(sessionId, () => {})

  const takeCarry = (carry: CommitCarry, files: FileChange[]): void => {
    const paths = files.map((f) => f.path)
    setMessage(carry.message)
    setKnownPaths(new Set(paths))
    setIncluded(new Set(paths.filter((p) => !carry.excluded.includes(p))))
    setCommitBaseline(new Set(paths))
    setDockOpen(carry.open)
  }

  useEffect(() => {
    const off = window.api.onReviewChanges((p) => {
      log('changes.push', { sessionId: p.sessionId, files: p.summary.files.length, git: p.vcs?.git ?? false })
      setPayload((prev) => ({
        ...p,
        summary:
          prev && prev.sessionId === p.sessionId ? reconcileSummary(prev.summary, p.summary) : p.summary
      }))
      setCommitError(null)
      if (p.file) setSelectedPath(p.file)
      if (p.carry) takeCarry(p.carry, p.summary.files)
      if (p.summary.files.length > 0) setCommittedCount(null)
    })
    log('window.ready')
    window.api.reviewWindowReady()
    return off
  }, [])

  useEffect(() => {
    window.api
      .getSettings()
      .then((s) => {
        setLayout(s.reviewDiffLayout)
        setScope(s.reviewDiffScope)
        setMdView(s.reviewMdView)
        setIgnore(s.reviewDiffIgnore)
      })
      .catch(() => {
      })
  }, [])

  const setLayoutPersist = (l: ReviewVM['layout']): void => {
    log('layout.toggle', { layout: l })
    setLayout(l)
    void window.api.saveReviewViewPrefs({ layout: l })
  }
  const setScopePersist = (s: ReviewVM['scope']): void => {
    log('scope.toggle', { scope: s })
    setScope(s)
    void window.api.saveReviewViewPrefs({ scope: s })
  }
  const setMdViewPersist = (v: ReviewVM['mdView']): void => {
    log('md.toggle', { mdView: v })
    setMdView(v)
    void window.api.saveReviewViewPrefs({ mdView: v })
  }
  const setIgnorePersist = (i: ReviewVM['ignore']): void => {
    log('ignore.toggle', { ignore: i })
    setIgnore(i)
    void window.api.saveReviewViewPrefs({ ignore: i })
  }
  const saveRecapMode = (mode: Parameters<ReviewVM['saveRecapMode']>[0]): void =>
    void window.api.saveReviewViewPrefs({ recapMode: mode })

  useEffect(() => {
    setRevScope({ kind: 'working' })
    setSelectedPath(payload?.file ?? null)
    setDockOpen(!!payload?.carry?.open)
    setMessage(payload?.carry?.message ?? '')
    setTmOn(false)
    setBranches(null)
    setKnownPaths(new Set())
    setIncluded(new Set())
    setCommittedCount(null)
  }, [sessionId])

  useEffect(() => setPrReceipt(null), [sessionId, payload?.vcs?.branch])

  useEffect(() => {
    if (revScope.kind !== 'branch' || !sessionId) {
      setBranchChanges(null)
      return
    }
    let cancelled = false
    const { base, branch } = revScope
    const read = branch ? window.api.getBranchTipChanges(sessionId, branch, base) : window.api.getBranchChanges(sessionId, base)
    read
      .then((bc) => {
        if (!cancelled) setBranchChanges(bc)
      })
      .catch(() => {
      })
    return () => {
      cancelled = true
    }
  }, [revScope, sessionId, payload])

  const clearErrors = (): void => {
    setCommitError(null)
    push.dismiss()
  }
  const askPush = (): void => {
    const say = (text: string): void => {
      setNotice(text)
      setTimeout(() => setNotice((n) => (n === text ? null : n)), 2000)
    }
    if (!vcs?.remote || vcs.unpushed.length === 0) return say(t('review.reason.nothingToPush'))
    if (tmOn || ((summary?.files.length ?? 0) === 0 && committedCount == null)) return say(t('review.notice.pushFromPanel'))
    vcsLog('push.ask', { unpushed: vcs.unpushed.length })
    if (revScope.kind === 'branch') setRevScope({ kind: 'working' })
    if (!dockOpen) openDock(true)
    setPushOpen(true)
  }
  useKeyRouter(REVIEW_BINDINGS, { commitError, pushFailure: push.failure, clearErrors, askPush }, reviewEscape)

  const title = payload?.projectName ? t('review.window.titleProject', { project: payload.projectName }) : t('review.window.title')
  useEffect(() => {
    document.title = title
  }, [title])

  const branchScoped = revScope.kind === 'branch'
  const activeSummary = branchScoped ? (branchChanges?.summary ?? null) : summary
  const files = activeSummary?.files ?? []
  const workingFiles = summary?.files ?? []
  const selected: FileChange | undefined = files.find((f) => f.path === selectedPath) ?? files[0]
  useEffect(() => {
    if (selected && selected.path !== selectedPath) {
      if (selectedPath != null) setNotice(t('review.notice.updated', { file: selected.fileName }))
      setSelectedPath(selected.path)
    }
  }, [selected, selectedPath])

  useEffect(() => {
    const files = summary?.files ?? []
    const { included: inc, knownPaths: known } = curationRef.current
    const rec = reconcileIncluded(known, inc, files.map((f) => f.path))
    setKnownPaths(rec.knownPaths)
    setIncluded(rec.included)
  }, [summary])

  useEffect(() => {
    if (!dockOpen) return
    setNewSinceCommitOpen(workingFiles.filter((f) => !commitBaseline.has(f.path)).length)
  }, [summary, dockOpen, commitBaseline])

  const selectedPaths = workingFiles.filter((f) => included.has(f.path)).map((f) => f.path)
  const buildNote = useMemo(() => computeBuildNote(workingFiles, included), [workingFiles, included])

  const setAllIncluded = (all: boolean): void => {
    setIncluded(all ? new Set(workingFiles.map((f) => f.path)) : new Set())
  }
  const toggleInclude = (path: string): void => {
    setIncluded((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }
  const excludeFiles = (paths: string[]): void => {
    const out = new Set(paths)
    setIncluded((prev) => new Set([...prev].filter((p) => !out.has(p))))
  }
  const trackFiles = async (paths: string[]): Promise<void> => {
    if (!sessionId || paths.length === 0) return
    vcsLog('track', { files: paths.length })
    const res = await window.api.trackFiles(sessionId, paths)
    if (res.kind === 'failed') setCommitError(t('review.error.initGit', { message: res.message }))
  }
  const openDock = (open: boolean): void => {
    if (open) {
      setCommitBaseline(new Set(workingFiles.map((f) => f.path)))
      setNewSinceCommitOpen(0)
      setLastCommitCount(null)
      setPrReceipt(null)
    }
    setDockOpen(open)
    setPrOpen(false)
  }
  const refreshCommitDock = (): void => {
    setCommitBaseline(new Set(workingFiles.map((f) => f.path)))
    setNewSinceCommitOpen(0)
    setLastCommitCount(null)
  }

  const onDraft = async (): Promise<void> => {
    if (!sessionId || selectedPaths.length === 0) return
    setDraftBusy(true)
    vcsLog('draft.request', { files: selectedPaths.length })
    try {
      const res = await window.api.draftCommitMessage(sessionId, selectedPaths)
      if (res) setMessage(res.message)
      else vcsLog.warn('draft.unavailable')
    } finally {
      setDraftBusy(false)
    }
  }

  const onCommit = async (thenPush: boolean): Promise<void> => {
    if (!sessionId || selectedPaths.length === 0 || !message.trim()) return
    setCommitBusy(true)
    setCommitError(null)
    vcsLog('commit', { files: selectedPaths.length, msgLen: message.trim().length, thenPush })
    try {
      const res = await window.api.commitChanges(sessionId, selectedPaths, message.trim())
      if (res.kind === 'ok') {
        vcsLog('commit.result', { kind: res.kind, thenPush })
        setMessage('')
        setReceiptCount(selectedPaths.length)
        window.setTimeout(() => setReceiptCount(null), 4000)
        setCommittedCount(selectedPaths.length)
        setLastCommitCount(selectedPaths.length)
        if (thenPush) setPushOpen(true)
      } else if (res.kind === 'failed') {
        vcsLog.error('commit.result', { kind: res.kind })
        setCommitError(t('review.error.commit', { message: res.message }))
      } else {
        vcsLog.warn('commit.result', { kind: res.kind })
      }
    } finally {
      setCommitBusy(false)
    }
  }

  const loadBranches = (): void => {
    if (!sessionId) return
    window.api
      .listBranches(sessionId)
      .then(setBranches)
      .catch(() => setBranches([]))
  }

  const loadParticipants = (): void => {
    if (!sessionId) return
    window.api
      .listPrParticipants(sessionId)
      .then(setParticipants)
      .catch(() => setParticipants([]))
  }

  const generatePr = async (base?: string): Promise<{ title: string; body: string } | null> => {
    if (!sessionId) return null
    setPrDraftBusy(true)
    vcsLog('pr.draft.request', { base: base ?? null })
    try {
      const res = await window.api.draftPr(sessionId, base)
      if (!res) vcsLog.warn('pr.draft.unavailable')
      return res ? { title: res.title, body: res.body } : null
    } finally {
      setPrDraftBusy(false)
    }
  }

  const receive = async (made: CreatedRequest): Promise<void> => {
    setPrReceipt(made)
    const read = await window.api.openRequest(made.sessionId)
    if (read?.url === made.url) setPrReceipt((kept) => kept && { ...kept, ...read })
  }

  const doCreatePr = async (draft: PrDraft): Promise<void> => {
    if (!sessionId) return
    setPrBusy(true)
    setCommitError(null)
    vcsLog('pr.request', { draft: draft.draft })
    try {
      const res = await window.api.createPr(sessionId, draft)
      if (res.kind === 'ok') {
        vcsLog('pr.result', { kind: res.kind })
        openDock(false)
        if ('request' in res) void receive(res.request)
      } else if (res.kind === 'failed') {
        vcsLog.error('pr.result', { kind: res.kind })
        setCommitError(t('review.error.pr', { message: res.message }))
      } else {
        vcsLog.warn('pr.result', { kind: res.kind })
      }
    } finally {
      setPrBusy(false)
    }
  }

  const emptyLine = reviewEmptyLine({
    branchScoped,
    workingSummary: summary,
    fileCount: files.length,
    branchChanges,
    base: branchScoped ? revScope.base : ''
  }, t)

  const local = useLocalHistory(sessionId)
  const history: HistoryVM = {
    ...local,
    show: (commit, file) => {
      setTmOn(false)
      local.show(commit, file)
    }
  }
  const vm = {
    history,
    activeId: sessionId,
    worktree,
    changes: summary ?? undefined,
    turnRunning,
    layout,
    scope,
    mdView,
    ignore,
    readerOpts,
    toggleReaderOpt,
    vcs,
    pushOpen,
    push,
    included,
    dockOpen,
    prOpen,
    newSinceCommitOpen,
    message,
    draftBusy,
    commitBusy,
    prBusy,
    prDraftBusy,
    branches,
    participants,
    commitFlash: receiptWhile(workingFiles.length > 0, receiptCount, vcs, t),
    prReceipt,
    commitError,
    committed: commitReceipt(committedCount, vcs, files.length === 0 && !branchScoped),
    lastCommit: commitReceipt(lastCommitCount, vcs, workingFiles.length === 0),
    revScope,
    branchChanges,
    tmOn,
    branchScoped,
    readOnly: offBranch(revScope) != null,
    activeSummary,
    files,
    workingFiles,
    selected,
    selectedPaths,
    buildNote,
    emptyLine,
    notice,
    showBack: false,
    canPopOut: false,
    setLayoutPersist,
    setScopePersist,
    setMdViewPersist,
    setIgnorePersist,
    setRevScope,
    setPushOpen,
    setMessage,
    openReviewWindow: () => {},
    setAllIncluded,
    toggleInclude,
    excludeFiles,
    trackFiles,
    openDock,
    setPrOpen: (pr: boolean) => {
      setDockOpen(true)
      setPrOpen(pr)
    },
    refreshCommitDock,
    onDraft,
    onCommit,
    doCreatePr,
    loadBranches,
    loadParticipants,
    generatePr,
    back: () => window.close(),
    toggleTm: () => {
      local.leave()
      setTmOn((o) => {
        log('tm.toggle', { on: !o })
        return !o
      })
    },
    selectFile: (f: FileChange) => {
      log('file.select', { path: f.path, changeType: f.changeType })
      setSelectedPath(f.path)
    },
    saveRecapMode
  } satisfies ReviewVM
  return { ...vm, ...boundTo(payload), ...windowDoors(vm) }
}
