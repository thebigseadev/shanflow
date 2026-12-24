// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { docZoom } from '../../../fontScale'
import { DragEdge } from './DragEdge'
import { PANEL_FLOOR_PX, THREAD_DRAGGED_MIN_PX } from './mode'
import { setToolWidth, type WidthSlot } from './widths'
import { liveWidth, type LiveTarget } from './liveWidth'
import { useT } from '../../../i18n'

export function paneStop(pane: HTMLElement | null, keep: number): number {
  const main = document.querySelector('.main')
  if (!pane || !main) return PANEL_FLOOR_PX
  const room = (pane.getBoundingClientRect().right - main.getBoundingClientRect().left) / docZoom()
  return Math.max(PANEL_FLOOR_PX, room - keep)
}

const paneWidth = (pane: HTMLElement | null): number => (pane ? pane.getBoundingClientRect().width / docZoom() : PANEL_FLOOR_PX)

export function ToolEdge({
  tool,
  slot,
  pane,
  targets,
  className
}: {
  tool: string
  slot: WidthSlot
  pane: () => HTMLElement | null
  targets?: () => LiveTarget[]
  className?: string | undefined
}): React.JSX.Element {
  const t = useT()
  const live = (): HTMLElement | null => pane() ?? (slot === 'float' ? document.querySelector<HTMLElement>('.ladder-float') : null)
  return (
    <DragEdge
      label={t('chrome.placement.resize')}
      className={className}
      width={() => paneWidth(live())}
      max={() => paneStop(live(), slot === 'float' ? 0 : THREAD_DRAGGED_MIN_PX)}
      set={(px) => setToolWidth(tool, slot, px)}
      live={liveWidth(targets ?? (() => [[live(), 'width', (px) => `${px}px`]]))}
    />
  )
}
