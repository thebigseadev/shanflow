// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { textRecord } from '../../../i18n/lazy'

export type PlacementMode = 'popover' | 'float' | 'dock' | 'bottom' | 'full' | 'window'

export type InWindowPlacement = Exclude<PlacementMode, 'window'>

export const PLACEMENT_LABEL: Readonly<Record<PlacementMode, string>> = textRecord({
  popover: 'chrome.placement.popover',
  float: 'chrome.placement.float',
  dock: 'chrome.placement.dock',
  bottom: 'chrome.placement.bottom',
  full: 'chrome.placement.full',
  window: 'chrome.placement.window'
})

export const LADDER_ORDER: readonly PlacementMode[] = ['popover', 'float', 'dock', 'bottom', 'full', 'window']

export const PANEL_FLOOR_PX = 300
export const THREAD_MIN_PX = 480
export const THREAD_DRAGGED_MIN_PX = 360
