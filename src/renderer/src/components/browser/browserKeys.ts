// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserNavTarget, BrowserPage, BrowserZoomStep } from '@shared/protocol'
import type { AppState } from '../../keymap'
import type { Binding, Bindings } from '../../shortcuts/router'
import { browserSlot } from './browserSlot'
import { focusComposer } from '../lib/composerRecovery'
import { trace } from '../lib/trace'
import { heldTip } from './heldTip'
import { browserFocused } from './browserFocus'
import { stepPlace } from '../../place-nav'
import { closePopover, openPopover } from '../../store/popover'
import { overlayAbove } from '../../store/surface-ladder'

const log = trace('app')


function focusedPage(s: AppState): string | null {
  if (!browserFocused() || !s.activeId) return null
  return browserSlot()?.pageId ?? null
}

function shownPage(s: AppState, pageId: string): BrowserPage | undefined {
  return Object.values(s.browserPages)
    .flat()
    .find((p) => p.id === pageId)
}

export function zoomFocusedPage(s: AppState, step: BrowserZoomStep): boolean {
  const pageId = focusedPage(s)
  if (pageId === null) return false
  const page = shownPage(s, pageId)
  if (page && heldTip(s, page, { forZoom: true })) return true
  log('zoomBrowser', { step })
  s.zoomBrowser(pageId, step)
  return true
}

export function browserFindsHere(s: AppState): boolean {
  const pageId = focusedPage(s)
  const page = pageId === null ? undefined : shownPage(s, pageId)
  return !!page?.url && page.control !== 'agent'
}

const nav = (to: Extract<BrowserNavTarget, string>): Binding<AppState> => ({
  when: (s) => focusedPage(s) !== null,
  run: (s) => s.navigateBrowser(focusedPage(s)!, to)
})

const agentDetailFocused = (s: AppState): boolean =>
  s.agentStack.length > 0 && !!document.activeElement?.closest('.bt-frame, .wfm')

const step = (dir: 1 | -1): Binding<AppState> => ({
  when: (s) => !overlayAbove(s, 'agent'),
  run: (s) => {
    const page = focusedPage(s)
    if (page !== null) s.navigateBrowser(page, dir < 0 ? 'back' : 'forward')
    else if (dir < 0 && agentDetailFocused(s)) s.popAgentTo(s.agentStack.length - 2)
    else stepPlace(s, dir)
  }
})

function pageEsc(s: AppState): void {
  if (s.turnNotices.length) s.clearTurnNotices()
  else if (!leaveOverlay(s)) focusComposer()
}

function leaveOverlay(s: AppState): boolean {
  const popover = openPopover(s)
  if (popover) closePopover(s, popover)
  else if (s.browserFull) s.setBrowserFull(false)
  else if (s.browserFloat) s.closeBrowser()
  return s.browserFull || s.browserFloat || !!popover
}

export const browserBindings: Bindings<AppState> = {
  pageEsc: { run: pageEsc },
  browserReload: nav('reload'),
  browserHardReload: nav('hardReload'),
  browserBack: step(-1),
  browserForward: step(1)
}
