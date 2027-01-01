// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { getT } from '../../i18n'
import type { PanelFacet } from '../../store/surface-types'
import { PANELS, type AppState } from '../dock/panels'
import { PLACEMENT_LABEL, type PlacementMode } from '../lib/placement/mode'
import type { Row } from './commandRows'

const PLACED: readonly PanelFacet[] = ['details', 'browser', 'files', 'changes', 'terminal', 'tasks', 'board', 'sessionMap']
const OWN_ROW: Partial<Record<PanelFacet, PlacementMode>> = { changes: 'window', terminal: 'bottom' }

export function placementRows(s: AppState): Row[] {
  if (s.view !== 'session' || !s.activeId) return []
  const t = getT()
  return PLACED.flatMap((tool) => {
    const { name, modes, place } = PANELS[tool]
    return modes
      .filter((m) => m !== OWN_ROW[tool])
      .map((m) => ({
        id: `place-${tool}-${m}`,
        label: t('chrome.palette.placeTool', { tool: t(name), placement: PLACEMENT_LABEL[m] }),
        words: ['placement', 'move', 'open in'],
        run: () => place(s, m)
      }))
  })
}
