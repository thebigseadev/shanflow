// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { setPanelStill } from '../components/lib/placement/panelStill'
import { fullFacets } from './dock-visibility'
import type { StoreGet } from './slices/kit'
import type { ToolId } from './tool-slot'

export function toConversation<T>(get: StoreGet, open: () => T): T {
  const from = get().activeId
  const opened = open()
  const full = fullFacets(get())[0]
  if (full) get().dismissTool(full as ToolId)
  if (get().activeId !== from) setPanelStill(true)
  return opened
}
