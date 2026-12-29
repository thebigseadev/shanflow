// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  BranchChanges,
  ChangesSummary,
  ChangeType,
  FileChange,
  VcsState
} from '@shared/protocol'
import type { ReviewScope } from '../changes/ScopeChip'
import { unreadableLine } from '../lib/noGit'
import { getT, type T } from '../../i18n'

export const offBranch = (scope: ReviewScope): string | undefined => (scope.kind === 'branch' ? scope.branch : undefined)

export const CHANGE_STATUS: Record<ChangeType, { word: string; cls: string }> = {
  M: { word: 'modified', cls: '' },
  A: { word: 'new', cls: 'ok' },
  D: { word: 'deleted', cls: 'del' },
  N: { word: 'new · untracked', cls: 'new' },
  R: { word: 'renamed', cls: '' }
}

export interface CommitReceipt {
  count: number
  sha: string | null
  branch: string | null
}

export function commitReceipt(count: number | null, vcs: VcsState | null, show: boolean): CommitReceipt | null {
  if (count == null || !show) return null
  return { count, sha: vcs?.unpushed[0]?.hash ?? vcs?.head ?? null, branch: vcs?.branch ?? null }
}

export function receiptLine(count: number, head: string | null | undefined, t: T = getT()): string {
  return head ? t('review.receipt.withSha', { count, sha: head }) : t('review.receipt.line', { count })
}

export function reviewEmptyLine(o: {
  branchScoped: boolean
  workingSummary: ChangesSummary | null
  fileCount: number
  branchChanges: BranchChanges | null
  base: string
  branch?: string | undefined
}, t: T = getT()): string | null {
  if (!o.branchScoped) {
    if (o.workingSummary?.gitElsewhere || o.workingSummary?.unreadable) return o.fileCount > 0 ? null : unreadableLine(o.workingSummary, t)
    if (o.workingSummary && !o.workingSummary.isGit) return t('review.empty.notGit')
    return o.fileCount > 0 ? null : t('review.empty.noChanges')
  }
  if (o.branchChanges == null)
    return o.branch ? t('review.empty.comparingBranch', { branch: o.branch, base: o.base }) : t('review.empty.comparing', { base: o.base })
  if (o.branchChanges.mergeBase == null) {
    return o.branchChanges.reason === 'unknown-ref'
      ? t('review.empty.branchNotFound')
      : t('review.empty.noCommonHistory', { base: o.branchChanges.base })
  }
  if (o.fileCount > 0) return null
  if (o.branchChanges.summary.unreadable) return unreadableLine(o.branchChanges.summary, t)
  return o.branch ? t('review.empty.noChangesOnBranch', { branch: o.branch }) : t('review.empty.noChangesOnThisBranch')
}

export function reconcileIncluded(
  knownPaths: Set<string>,
  included: Set<string>,
  paths: string[]
): { knownPaths: Set<string>; included: Set<string> } {
  const next = new Set<string>()
  for (const p of paths) if (!knownPaths.has(p) || included.has(p)) next.add(p)
  return { knownPaths: new Set(paths), included: next }
}

export const prHost = (gitlab?: boolean): { host: 'gitlab' | 'other' } => ({ host: gitlab ? 'gitlab' : 'other' })

export function commitActionReasons(o: {
  turnRunning: boolean
  noneSelected: boolean
  emptyMessage: boolean
  hasRemote: boolean
  gh: boolean
  gitlab?: boolean | undefined
  branch: string | null
  unpushedCount: number
}, t: T = getT()): { commit: string | null; push: string | null; pr: string | null } {
  const turn = t('review.reason.turnRunning')
  const commit = o.turnRunning
    ? turn
    : o.noneSelected
      ? t('review.reason.noFiles')
      : o.emptyMessage
        ? t('review.reason.noMessage')
        : null
  const push = !o.hasRemote
    ? t('review.reason.noRemote')
    : o.unpushedCount === 0
      ? t('review.reason.nothingToPush')
      : null
  const pr = o.turnRunning
    ? turn
    : !o.hasRemote
      ? t('review.reason.noRemote')
      : !o.gh
        ? t('review.reason.noGh', prHost(o.gitlab))
        : o.branch == null
          ? t('review.reason.detached')
          : o.unpushedCount > 0
            ? t('review.reason.pushFirst')
            : null
  return { commit, push, pr }
}

const CODE_EXT = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts)$/
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function computeBuildNote(
  workingFiles: FileChange[],
  included: Set<string>
): { kept: string; leftOut: string } | null {
  const kept = workingFiles.filter((f) => included.has(f.path) && CODE_EXT.test(f.fileName))
  const left = workingFiles.filter((f) => !included.has(f.path) && CODE_EXT.test(f.fileName))
  if (kept.length === 0 || left.length === 0) return null
  for (const out of left) {
    const base = out.fileName.replace(CODE_EXT, '')
    if (base.length < 3) continue
    const ref = new RegExp(
      `(?:import|require|from)\\b[^'"\`]*['"\`][^'"\`]*(?:^|/)${escapeRegExp(base)}(?:\\.[a-z]+)?['"\`]`
    )
    for (const k of kept) {
      if (k.hunks.some((h) => (h.type === 'add' || h.type === 'ctx') && ref.test(h.text)))
        return { kept: k.fileName, leftOut: out.fileName }
    }
  }
  return null
}
