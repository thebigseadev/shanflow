// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { escYields } from '../../store/surface-ladder'
import { PlacementShell } from '../lib/placement/PlacementShell'
import type { InWindowPlacement, PlacementMode } from '../lib/placement/mode'
import { DetailsPanel } from './DetailsPanel'
import { useT } from '../../i18n'

const MODES: PlacementMode[] = ['popover', 'float', 'dock', 'full']

const aboveDetails = (at: PlacementMode): boolean => escYields(useStore.getState(), at) || !!document.querySelector('.dtl-beside')

export function DetailsSurface({ placement }: { placement: InWindowPlacement }): React.JSX.Element {
  const sessionId = useStore((s) => s.activeId)
  const setPlacement = useStore((s) => s.setDetailsPlacement)
  const close = useStore((s) => (placement === 'dock' ? s.toggleDockCollapsed : s.closeDetails))
  const t = useT()
  return (
    <PlacementShell
      className="dtl-surface"
      placement={placement}
      allowedModes={MODES}
      onPlacement={setPlacement}
      widthTool="details"
      draggable
      resizable
      floatOpening="360px"
      label={t('chrome.palette.details')}
      title={<span className="nm">{t('chrome.palette.details')}</span>}
      closeInDock
      onClose={close}
      closeTitle={t('common.close')}
      overlayAbove={() => aboveDetails(placement)}
    >
      {sessionId ? (
        <DetailsPanel sessionId={sessionId} />
      ) : (
        <div className="pfacet-body">
          <div className="ov-empty">{t('chrome.details.noSession')}</div>
        </div>
      )}
    </PlacementShell>
  )
}
