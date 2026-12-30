// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { findAside, waitingLookup } from './aside-model'
import { asideOpen } from './aside-selectors'
import type { State } from './types'

export function asideEsc(s: State): { action: string; run: () => void } | null {
  const sid = s.activeId
  const st = sid ? s.asides[sid] : undefined
  if (!sid || !st || !asideOpen(s)) return null
  const card = st.page.at === 'aside' ? waitingLookup(findAside(st, st.page.id)) : undefined
  if (card) return { action: 'declineAsideLookup', run: () => s.answerAsideLookup(sid, card.id, 'deny') }
  if (st.page.at === 'new' && !st.draft.trim() && st.list.length) return { action: 'leaveNewAside', run: s.leaveNewAside }
  return { action: 'toggleAsides', run: s.toggleAsides }
}
