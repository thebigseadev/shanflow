// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { PanelIntegrateView, type PanelIntegrateProps } from './PanelIntegrateView'

export function PanelIntegrate(props: PanelIntegrateProps): React.JSX.Element {
  return <PanelIntegrateView {...props} createdRequests={useStore((s) => s.createdRequests)} />
}
