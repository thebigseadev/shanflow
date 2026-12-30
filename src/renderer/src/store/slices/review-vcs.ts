// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BranchChanges, BranchInfo, CommitCarry, CreatedRequest, CreatedRequests, CreatePrResult, DiffIgnore, DiffLayout, DiffScope, MdView, PrDraft, PrParticipant, RecapMode, VcsState } from '@shared/protocol'
import type { Slice } from './kit'
import { receiptLine, reconcileIncluded } from '../../components/review/reviewLogic'
import { trace } from '../../components/lib/trace'
import type { ReaderOpts } from '../../review/ReaderSettingsMenu'
import { getT } from '../../i18n'

const vcsLog = trace('vcs')
const api = window.api

let branchKey: string | null = null
let branchLoad: { key: string; sig: string; again: boolean } | null = null
let landedBranch: string | null = null

export const scopeKey = (base: string, branch?: string): string => (branch ? `${base}...${branch}` : base)

export interface ReviewPrefs {
  layout: DiffLayout
  scope: DiffScope
  mdView: MdView
  ignore: DiffIgnore
}

export const vcsOf = (s: { reviewVcs: Pick<ReviewVcs, 'vcs' | 'vcsSession'> }, sid: string | null | undefined): VcsState | null =>
  sid && s.reviewVcs.vcsSession === sid ? s.reviewVcs.vcs : null

interface PrReceiptState {
  request: CreatedRequest
  branch: string | null | undefined
}

type PrReceiptIn = {
  prReceipt: PrReceiptState | null
  activeId: string | null
  reviewVcs: Pick<ReviewVcs, 'vcs' | 'vcsSession'>
  createdRequests: CreatedRequests
}

export function prReceiptOf(s: PrReceiptIn): CreatedRequest | null {
  const { prReceipt: kept, activeId } = s
  if (!kept || kept.request.sessionId !== activeId || kept.branch !== vcsOf(s, activeId)?.branch) return null
  return s.createdRequests.requests.find((r) => r.url === kept.request.url) ?? kept.request
}

export interface ReviewVcs {
  vcs: VcsState | null
  vcsSession: string | null
  branchChanges: BranchChanges | null
  branchBase: string | null
  included: Set<string>
  knownPaths: Set<string>
  commitBaseline: Set<string>
  newSinceCommitOpen: number
  commitOpen: boolean
  prOpen: boolean
  session: string | null
  message: string
  draftBusy: boolean
  commitBusy: boolean
  prBusy: boolean
  prDraftBusy: boolean
  branches: BranchInfo[] | null
  participants: PrParticipant[] | null
  commitFlash: string | null
  commitError: string | null
  committedCount: number | null
  lastCommitCount: number | null
}

export interface ReviewVcsSlice {
  reviewVcs: ReviewVcs
  prReceipt: PrReceiptState | null
  reviewPrefs: ReviewPrefs
  readerOpts: ReaderOpts
  toggleReaderOpt(k: keyof ReaderOpts): void

  watchSessionChanges(sessionId: string): void
  unwatchSessionChanges(sessionId: string): void

  loadReviewPrefs(): Promise<void>
  setReviewLayout(layout: DiffLayout): void
  setReviewScope(scope: DiffScope): void
  setReviewMdView(mdView: MdView): void
  setReviewIgnore(ignore: DiffIgnore): void
  saveReviewRecapMode(mode: RecapMode): void

  claimReviewVcs(sessionId: string | null): void
  takeCommitCarry(sessionId: string, carry: CommitCarry): void
  probeReviewVcs(sessionId: string): Promise<void>
  loadBranchChanges(sessionId: string, base: string, workingSig?: string, branch?: string): Promise<void>
  clearBranchChanges(): void

  reconcileReviewIncluded(paths: string[]): void
  setAllReviewIncluded(all: boolean): void
  toggleReviewInclude(path: string): void
  excludeReviewFiles(paths: string[]): void
  setReviewMessage(message: string): void
  snapshotCommitBaseline(sessionId: string): void
  updateNewSinceCommit(sessionId: string): void
  setReviewCommitOpen(open: boolean, pr?: boolean): void

  refreshReviewAfterMutation(sessionId: string): Promise<void>
  trackReviewFiles(sessionId: string, paths: string[]): Promise<void>
  ignoreReviewFiles(sessionId: string, paths: string[]): Promise<void>
  draftReviewCommit(sessionId: string): Promise<void>
  loadReviewBranches(sessionId: string): Promise<void>
  loadReviewParticipants(sessionId: string): Promise<void>
  draftReviewPr(sessionId: string, base?: string): Promise<{ title: string; body: string } | null>
  commitReview(sessionId: string, thenPush: boolean): Promise<{ openPush: boolean }>
  createReviewPr(sessionId: string, draft: PrDraft): Promise<void>
}

const freshReviewVcs = (): ReviewVcs => ({
  vcs: null,
  vcsSession: null,
  branchChanges: null,
  branchBase: null,
  included: new Set(),
  knownPaths: new Set(),
  commitBaseline: new Set(),
  newSinceCommitOpen: 0,
  commitOpen: false,
  prOpen: false,
  session: null,
  message: '',
  draftBusy: false,
  commitBusy: false,
  prBusy: false,
  prDraftBusy: false,
  branches: null,
  participants: null,
  commitFlash: null,
  commitError: null,
  committedCount: null,
  lastCommitCount: null
})

function includedWorkingPaths(files: { path: string }[], included: Set<string>): string[] {
  return files.filter((f) => included.has(f.path)).map((f) => f.path)
}

async function fetchReviewPrefs(): Promise<ReviewPrefs | null> {
  try {
    const s = await api.getSettings()
    return {
      layout: s.reviewDiffLayout,
      scope: s.reviewDiffScope,
      mdView: s.reviewMdView,
      ignore: s.reviewDiffIgnore
    }
  } catch {
    return null
  }
}

function clearedReviewVcs(): Partial<ReviewVcs> {
  return {
    vcs: null,
    vcsSession: null,
    newSinceCommitOpen: 0,
    commitBaseline: new Set(),
    commitOpen: false,
    prOpen: false,
    message: '',
    commitError: null,
    committedCount: null,
    lastCommitCount: null,
    branches: null,
    knownPaths: new Set(),
    draftBusy: false,
    commitBusy: false,
    prBusy: false,
    prDraftBusy: false
  }
}

export const createReviewVcsSlice: Slice<ReviewVcsSlice> = (set, get) => {
  const patch = (p: Partial<ReviewVcs>): void => set((s) => ({ reviewVcs: { ...s.reviewVcs, ...p } }))
  const owns = (sid: string): boolean => get().reviewVcs.session === sid
  const patchFor = (sid: string, p: Partial<ReviewVcs>): void => {
    if (owns(sid)) patch(p)
  }
  const workingFiles = (sid: string): { path: string }[] => get().changes[sid]?.files ?? []
  const settleCommit = (sid: string, count: number): void => {
    const cleared = workingFiles(sid).length === 0
    patch({ committedCount: cleared ? count : null, lastCommitCount: cleared ? count : null })
    if (cleared) return
    patch({ commitFlash: receiptLine(count, get().reviewVcs.vcs?.head) })
    window.setTimeout(() => patch({ commitFlash: null }), 4000)
  }
  const closeOnReceipt = (made: CreatePrResult): void => {
    get().setReviewCommitOpen(false)
    if ('request' in made) set({ prReceipt: { request: made.request, branch: get().reviewVcs.vcs?.branch } })
  }
  const savePref = (p: Partial<ReviewPrefs>): void => {
    set((s) => ({ reviewPrefs: { ...s.reviewPrefs, ...p } }))
    void api.saveReviewViewPrefs(p)
  }

  return {
    reviewVcs: freshReviewVcs(),
    prReceipt: null,
    reviewPrefs: { layout: 'unified', scope: 'changes', mdView: 'code', ignore: 'none' },
    readerOpts: { wrap: false, syncScroll: true, collapse: true },
    toggleReaderOpt: (k) => set((s) => ({ readerOpts: { ...s.readerOpts, [k]: !s.readerOpts[k] } })),

    watchSessionChanges: (sid) => {
      void api.watchChanges(sid)
      void get().loadChanges(sid)
    },
    unwatchSessionChanges: (sid) => void api.unwatchChanges(sid),

    loadReviewPrefs: async (): Promise<void> => {
      const prefs = await fetchReviewPrefs()
      if (prefs) set({ reviewPrefs: prefs })
    },
    setReviewLayout: (layout) => savePref({ layout }),
    setReviewScope: (scope) => savePref({ scope }),
    setReviewMdView: (mdView) => savePref({ mdView }),
    setReviewIgnore: (ignore) => {
      set((s) => ({ reviewPrefs: { ...s.reviewPrefs, ignore } }))
      void api.saveReviewViewPrefs({ ignore }).then(() => {
        const id = get().activeId
        if (id) void get().loadChanges(id)
      })
    },
    saveReviewRecapMode: (mode) => void api.saveReviewViewPrefs({ recapMode: mode }),

    claimReviewVcs: (sid) => {
      if (get().reviewVcs.session !== sid) patch({ ...clearedReviewVcs(), session: sid })
    },

    takeCommitCarry: (sid, carry) => {
      get().claimReviewVcs(sid)
      patch({ message: carry.message, included: new Set(), knownPaths: new Set(carry.excluded) })
      get().reconcileReviewIncluded(workingFiles(sid).map((f) => f.path))
      if (carry.open) get().snapshotCommitBaseline(sid)
      get().setReviewCommitOpen(carry.open)
    },

    probeReviewVcs: async (sid): Promise<void> => {
      try {
        const v = await api.probeVcsCapabilities(sid)
        if (get().activeId === sid) patch({ vcs: v, vcsSession: sid })
      } catch {
      }
    },

    loadBranchChanges: async (sid, base, sig = '', branch): Promise<void> => {
      const scope = scopeKey(base, branch)
      const key = `${sid}\0${base}\0${branch ?? ''}`
      if (branchKey !== key || get().reviewVcs.branchBase !== scope) {
        branchKey = key
        landedBranch = null
        patch({ branchBase: scope, branchChanges: null })
      }
      if (branchLoad?.key === key) {
        if (branchLoad.sig !== sig) Object.assign(branchLoad, { sig, again: true })
        return
      }
      if (landedBranch === `${key}\0${sig}`) return
      const load = { key, sig, again: true }
      branchLoad = load
      const live = (): boolean => get().activeId === sid && branchKey === key && get().reviewVcs.branchBase === scope
      const compare = async (asked: string): Promise<void> => {
        try {
          const bc = await (branch ? api.getBranchTipChanges(sid, branch, base) : api.getBranchChanges(sid, base))
          if (!live()) return
          patch({ branchChanges: bc })
          landedBranch = `${key}\0${asked}`
        } catch {
        }
      }
      try {
        while (load.again && live()) {
          load.again = false
          await compare(load.sig)
        }
      } finally {
        if (branchLoad === load) branchLoad = null
      }
    },
    clearBranchChanges: () => {
      branchKey = null
      landedBranch = null
      patch({ branchChanges: null, branchBase: null })
    },

    reconcileReviewIncluded: (paths) =>
      set((s) => {
        const rv = s.reviewVcs
        const rec = reconcileIncluded(rv.knownPaths, rv.included, paths)
        const committedCount = paths.length > 0 ? null : rv.committedCount
        return { reviewVcs: { ...rv, ...rec, committedCount } }
      }),
    setAllReviewIncluded: (all) =>
      set((s) => {
        const wf = s.activeId ? (s.changes[s.activeId]?.files ?? []) : []
        return {
          reviewVcs: {
            ...s.reviewVcs,
            included: all ? new Set(wf.map((f) => f.path)) : new Set()
          }
        }
      }),
    toggleReviewInclude: (path) =>
      set((s) => {
        const next = new Set(s.reviewVcs.included)
        next.has(path) ? next.delete(path) : next.add(path)
        return { reviewVcs: { ...s.reviewVcs, included: next } }
      }),
    excludeReviewFiles: (paths) =>
      set((s) => {
        const included = new Set(s.reviewVcs.included)
        for (const p of paths) included.delete(p)
        return { reviewVcs: { ...s.reviewVcs, included } }
      }),
    setReviewMessage: (message) => patch({ message }),

    snapshotCommitBaseline: (sid) =>
      patch({
        commitBaseline: new Set(workingFiles(sid).map((f) => f.path)),
        newSinceCommitOpen: 0,
        lastCommitCount: null
      }),
    updateNewSinceCommit: (sid) => {
      const base = get().reviewVcs.commitBaseline
      patch({ newSinceCommitOpen: workingFiles(sid).filter((f) => !base.has(f.path)).length })
    },
    setReviewCommitOpen: (open, pr = false) => {
      patch({ commitOpen: open, prOpen: open && pr })
      if (open) set({ prReceipt: null })
    },

    refreshReviewAfterMutation: async (sid): Promise<void> => {
      await get().loadChanges(sid)
      await get().probeReviewVcs(sid)
    },

    trackReviewFiles: async (sid, paths): Promise<void> => {
      if (paths.length === 0) return
      const res = await api.trackFiles(sid, paths)
      if (res.kind === 'ok') await get().refreshReviewAfterMutation(sid)
      else if (res.kind === 'failed') patch({ commitError: getT()('chrome.vcs.trackFailed', { message: res.message }) })
    },

    ignoreReviewFiles: async (sid, paths): Promise<void> => {
      if (paths.length === 0) return
      const res = await api.ignoreFiles(sid, paths)
      if (res.kind === 'ok') await get().refreshReviewAfterMutation(sid)
      else if (res.kind === 'failed') patch({ commitError: getT()('chrome.vcs.ignoreFailed', { message: res.message }) })
    },

    draftReviewCommit: async (sid): Promise<void> => {
      const paths = includedWorkingPaths(workingFiles(sid), get().reviewVcs.included)
      if (paths.length === 0) return
      patch({ draftBusy: true })
      vcsLog('draft.request', { files: paths.length })
      try {
        const res = await api.draftCommitMessage(sid, paths)
        if (res) patchFor(sid, { message: res.message })
        else vcsLog.warn('draft.unavailable')
      } finally {
        patchFor(sid, { draftBusy: false })
      }
    },

    loadReviewBranches: async (sid): Promise<void> => {
      try {
        const list = await api.listBranches(sid)
        if (get().activeId === sid) patch({ branches: list })
      } catch {
        if (get().activeId === sid) patch({ branches: [] })
      }
    },

    loadReviewParticipants: async (sid): Promise<void> => {
      try {
        const list = await api.listPrParticipants(sid)
        if (get().activeId === sid) patch({ participants: list })
      } catch {
        if (get().activeId === sid) patch({ participants: [] })
      }
    },

    draftReviewPr: async (sid, base): Promise<{ title: string; body: string } | null> => {
      patch({ prDraftBusy: true })
      vcsLog('pr.draft.request', { base: base ?? null })
      try {
        const res = await api.draftPr(sid, base)
        if (!res) vcsLog.warn('pr.draft.unavailable')
        return res ? { title: res.title, body: res.body } : null
      } finally {
        patch({ prDraftBusy: false })
      }
    },

    commitReview: async (sid, thenPush): Promise<{ openPush: boolean }> => {
      const files = get().changes[sid]?.files ?? []
      const paths = includedWorkingPaths(files, get().reviewVcs.included)
      const msg = get().reviewVcs.message.trim()
      if (paths.length === 0 || !msg) return { openPush: false }
      patch({ commitBusy: true, commitError: null })
      vcsLog('commit', { files: paths.length, msgLen: msg.length, thenPush })
      try {
        const res = await api.commitChanges(sid, paths, msg)
        if (res.kind === 'ok') {
          vcsLog('commit.result', { kind: res.kind, thenPush })
          patchFor(sid, { message: '' })
          await get().refreshReviewAfterMutation(sid)
          if (!owns(sid)) return { openPush: false }
          settleCommit(sid, paths.length)
          return { openPush: thenPush }
        }
        if (res.kind === 'failed') {
          vcsLog.error('commit.result', { kind: res.kind })
          patchFor(sid, { commitError: getT()('chrome.vcs.commitFailed', { message: res.message }) })
        } else {
          vcsLog.warn('commit.result', { kind: res.kind })
        }
        return { openPush: false }
      } finally {
        patchFor(sid, { commitBusy: false })
      }
    },

    createReviewPr: async (sid, draft): Promise<void> => {
      patch({ prBusy: true, commitError: null })
      vcsLog('pr.request', { draft: draft.draft })
      try {
        const res = await api.createPr(sid, draft)
        if (res.kind === 'ok') {
          vcsLog('pr.result', { kind: res.kind })
          if (owns(sid)) closeOnReceipt(res)
          void get().refreshReviewAfterMutation(sid)
        } else if (res.kind === 'failed') {
          vcsLog.error('pr.result', { kind: res.kind })
          patchFor(sid, { commitError: getT()('review.error.pr', { message: res.message }) })
        } else {
          vcsLog.warn('pr.result', { kind: res.kind })
        }
      } finally {
        patchFor(sid, { prBusy: false })
      }
    }
  }
}
