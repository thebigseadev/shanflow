// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { PanelFacet } from '../../store/surface-types'
import { ErrorBoundary } from '../ErrorBoundary'
import type { InWindowPlacement } from '../lib/placement/mode'
import { PlacementFrame } from '../lib/placement/PlacementFrame'
import { useT } from '../../i18n'
import { PANELS } from './panels'

interface Shown {
  tool: PanelFacet
  at: InWindowPlacement
  children: ReactNode
}

export function PanelGuard({ tool, at, children }: Shown): React.JSX.Element {
  return (
    <ErrorBoundary
      key={tool}
      frame={(message) => (
        <FailedPanel tool={tool} at={at}>
          {message}
        </FailedPanel>
      )}
    >
      {children}
    </ErrorBoundary>
  )
}

function FailedPanel({ tool, at, children }: Shown): React.JSX.Element {
  const t = useT()
  const panel = PANELS[tool]
  const name = t(panel.name)
  return (
    <PlacementFrame
      placement={at}
      allowedModes={panel.modes}
      onPlacement={(m) => panel.place(useStore.getState(), m)}
      widthTool={tool}
      draggable
      resizable
      label={name}
      title={<span className="nm">{name}</span>}
      closeInDock
      onClose={() => panel.close(useStore.getState())}
      closeTitle={t('common.close')}
    >
      {children}
    </PlacementFrame>
  )
}
