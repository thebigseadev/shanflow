// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryCandidate } from '@shared/protocol'

export const preselected = (candidates: readonly HistoryCandidate[]): Set<string> =>
  new Set(candidates.filter((c) => c.exists).map((c) => c.path))

export const skippedOf = (candidates: readonly HistoryCandidate[], picked: ReadonlySet<string>): string[] =>
  candidates.filter((c) => c.exists && !picked.has(c.path)).map((c) => c.path)
