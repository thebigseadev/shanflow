// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CommitCarry } from '@shared/protocol'
import type { State } from '../types'

export function commitCarryOf(s: State, sessionId: string): CommitCarry | undefined {
  const v = s.reviewVcs
  if (v.session !== sessionId) return undefined
  const excluded = [...v.knownPaths].filter((p) => !v.included.has(p))
  if (!v.message && !excluded.length && !v.commitOpen) return undefined
  return { message: v.message, excluded, open: v.commitOpen }
}
