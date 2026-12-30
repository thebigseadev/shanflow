// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import type { ReviewOpenIntent, State } from '../types'
import { isDockShownView, panelOpen, reviewDockShown } from '../dock-visibility'
import { filesGiveWay } from './files-place'
import { keepOpen } from '../keep-open'
import { registerToolSlot } from '../tool-slot'
import { trace } from '../../components/lib/trace'
import type { Slice, StoreGet, StoreSet } from './kit'

const log = trace('store')

export function changesShownAt(s: State): InAppPlacement | null {
  if (s.reviewFull) return 'full'
  if (s.reviewFloat) return 'float'
  if (reviewDockShown(s)) return 'dock'
  if (s.panelFacet === 'changes' && panelOpen(s) && isDockShownView(s.view)) return 'dock'
  return null
}

export function readingFile(s: State): string | null {
  return changesShownAt(s) && (s.reviewDocked || s.reviewFull) ? s.reviewReadingPath : null
}

export interface ChangesPlaceSlice {
  pendingReviewOpen: ReviewOpenIntent | null
  reviewFull: boolean
  reviewFloat: boolean
  reviewDocked: boolean
  reviewKept: string | null

  openReview(intent?: ReviewOpenIntent, keepReader?: boolean): Promise<void>
  closeReview(): void
  showChanges(placement?: InAppPlacement, reopen?: boolean): void
  placeChanges(placement: InAppPlacement, file: string | null): void
  hideChanges(): void
  toggleChanges(): void
}

function takeSlot(s: State, at: InAppPlacement): Partial<State> {
  if (at === 'dock') {
    if (s.dockCollapsed) s.toggleDockCollapsed()
    return { panelFacet: 'changes', ...filesGiveWay(s) }
  }
  if (at === 'float' && panelOpen(s)) s.toggleDockCollapsed()
  return { ...(at === 'full' ? { panelFacet: 'changes' as const } : {}), ...filesGiveWay(s) }
}

function sessionView(s: State): { view?: 'session' } {
  return s.activeId != null && !isDockShownView(s.view) ? { view: 'session' } : {}
}

function openAt(set: StoreSet, get: StoreGet, at: InAppPlacement, intent?: ReviewOpenIntent): Promise<void> {
  const s = get()
  const id = s.activeId
  log('openReview', { at, intent: typeof intent === 'object' ? 'file' : (intent ?? null) })
  s.showSide()
  s.rememberPlacement('changes', at)
  const inPlace = intent === 'commit' || intent === 'pr'
  set({
    reviewDocked: at !== 'full' && !inPlace,
    reviewFull: at === 'full',
    reviewFloat: at === 'float',
    changesScope: null,
    pendingReviewOpen: inPlace ? null : (intent ?? null),
    ...takeSlot(s, at),
    ...sessionView(s)
  })
  if (inPlace && at === 'dock') get().revealFacet('changes')
  if (inPlace && id) {
    if (s.compareBase) s.setCompareBase(id, null)
    s.claimReviewVcs(id)
    s.snapshotCommitBaseline(id)
    s.setReviewCommitOpen(true, intent === 'pr')
  }
  return id ? get().loadChanges(id) : Promise.resolve()
}

function showAt(set: StoreSet, get: StoreGet, at: InAppPlacement): void {
  const s = get()
  log('showChanges', { at })
  s.showSide()
  s.rememberPlacement('changes', at)
  set({ reviewDocked: false, reviewFull: at === 'full', reviewFloat: at === 'float', ...takeSlot(s, at), ...sessionView(s) })
  if (at === 'dock') get().revealFacet('changes')
}

export const createChangesPlaceSlice: Slice<ChangesPlaceSlice> = (set, get, store) => {
  keepOpen(store, (s) => s.activeId, { reviewKept: null }, (left) => ({ reviewKept: changesShownAt(left) ? readingFile(left) : left.reviewKept }))
  return changesPlace(set, get)
}

const changesPlace = (set: StoreSet, get: StoreGet): ChangesPlaceSlice => ({
  pendingReviewOpen: null,
  reviewFull: false,
  reviewFloat: false,
  reviewDocked: false,
  reviewKept: null,

  openReview: (intent, keepReader) => {
    const s = get()
    const keep = keepReader && s.reviewDocked
    const done = openAt(set, get, s.reviewFull ? 'full' : s.reviewFloat ? 'float' : s.placements.changes, intent)
    if (keep && !get().reviewFull) set({ reviewDocked: true })
    return done
  },

  closeReview: () => {
    const s = get()
    if (s.reviewDocked) set({ reviewDocked: false, pendingReviewOpen: null })
    else if (s.reviewFull) set({ reviewFull: false, pendingReviewOpen: null, dockCollapsed: false })
  },

  showChanges: (placement, reopen = false) => {
    const s = get()
    const at = placement ?? changesShownAt(s) ?? s.placements.changes
    const kept = reopen ? keptFile(s) : null
    if (s.reviewKept) set({ reviewKept: null })
    if (kept) void openAt(set, get, at, { file: kept })
    else showAt(set, get, at)
  },

  placeChanges: (placement, file) => {
    const s = get()
    log('placeChanges', { from: changesShownAt(s), to: placement })
    s.rememberPlacement('changes', placement)
    if (s.reviewFull || s.reviewDocked) void openAt(set, get, placement, file ? { file } : undefined)
    else showAt(set, get, placement)
  },

  hideChanges: () => {
    const s = get()
    log('hideChanges', { at: changesShownAt(s) })
    if (s.panelFacet === 'changes' && panelOpen(s)) s.toggleDockCollapsed()
    const file = readingFile(s)
    set({
      reviewDocked: false,
      reviewFull: false,
      reviewFloat: false,
      pendingReviewOpen: null,
      gitHistory: null,
      ...(changesShownAt(s) ? { reviewKept: file } : {})
    })
    s.claimReviewVcs(null)
  },

  toggleChanges: () => {
    const s = get()
    const at = changesShownAt(s)
    if (s.sideHidden && at !== 'full') {
      s.showSide()
      if (at) return
    }
    if (at) s.hideChanges()
    else s.summonTool('changes')
  }
})

export function keptFile(s: State): string | null {
  return s.changes[s.activeId!]?.files.some((f) => f.path === s.reviewKept) ? s.reviewKept : null
}

registerToolSlot('changes', {
  show: (s, p) => s.showChanges(p, true),
  hide: (s) => s.hideChanges()
})
