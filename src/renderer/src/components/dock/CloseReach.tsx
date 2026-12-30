// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../store'
import { closesForProject } from '../../store/panel-places'
import { ownPopover } from '../../store/popover'
import { boardProjectId } from '../../store/slices/board-surface'
import { CloseReachContext } from '../lib/placement/closeReach'
import type { PlacementMode } from '../lib/placement/mode'
import { useT } from '../../i18n'

export function CloseReach({ children }: { children: ReactNode }): React.JSX.Element {
  const t = useT()
  const project = useStore((s) => s.projects.find((p) => p.id === boardProjectId(s))?.name) ?? ''
  const stays = useStore(closesForProject)
  const popover = useStore(ownPopover) ?? undefined
  const onPoint = useStore((s) => s.tmOn)
  const reach = (at: PlacementMode): string | undefined => {
    if (at === 'popover') return popover && t(popover === 'details' ? 'chrome.placement.closeProject' : 'chrome.placement.closeSession', { project })
    if (onPoint && at !== 'full') return undefined
    return at === 'bottom' || (stays && at !== 'full') ? t('chrome.placement.closeProject', { project }) : t('chrome.placement.closeSession')
  }
  return <CloseReachContext.Provider value={reach}>{children}</CloseReachContext.Provider>
}
