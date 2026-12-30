// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesSummary, DiffLine, FileChange } from '@shared/protocol'

function sameLine(a: DiffLine, b: DiffLine): boolean {
  return a.type === b.type && a.text === b.text && a.oldNo === b.oldNo && a.newNo === b.newNo
}

function sameFile(a: FileChange, b: FileChange): boolean {
  if (
    a.path !== b.path ||
    a.changeType !== b.changeType ||
    a.conflicted !== b.conflicted ||
    a.oldPath !== b.oldPath ||
    a.additions !== b.additions ||
    a.deletions !== b.deletions ||
    a.binary !== b.binary ||
    a.sizeDelta !== b.sizeDelta ||
    a.truncated !== b.truncated ||
    a.unreadable !== b.unreadable ||
    a.hunks.length !== b.hunks.length
  )
    return false
  for (let i = 0; i < a.hunks.length; i++) if (!sameLine(a.hunks[i]!, b.hunks[i]!)) return false
  return true
}

export function reconcileSummary(
  prev: ChangesSummary | null | undefined,
  next: ChangesSummary
): ChangesSummary {
  if (!prev) return next
  const byPath = new Map(prev.files.map((f) => [f.path, f]))
  let identical = prev.files.length === next.files.length
  const files = next.files.map((f, i) => {
    const old = byPath.get(f.path)
    if (old && sameFile(old, f)) {
      if (prev.files[i] !== old) identical = false
      return old
    }
    identical = false
    return f
  })
  if (
    identical &&
    prev.isGit === next.isGit &&
    prev.unreadable === next.unreadable &&
    prev.gitElsewhere === next.gitElsewhere &&
    prev.additions === next.additions &&
    prev.deletions === next.deletions
  )
    return prev
  return { ...next, files }
}
