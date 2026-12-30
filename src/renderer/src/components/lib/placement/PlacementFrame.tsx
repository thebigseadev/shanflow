// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../../store'
import { escYields } from '../../../store/surface-ladder'
import { PlacementShell, type PlacementShellProps } from './PlacementShell'

export interface PlacementFrameProps extends Omit<PlacementShellProps, 'overlayAbove'> {
  ownsEscape?: () => boolean
}

export function PlacementFrame({ ownsEscape, ...props }: PlacementFrameProps): React.JSX.Element {
  return <PlacementShell {...props} overlayAbove={() => escYields(useStore.getState(), props.placement) || ownsEscape?.() === true} />
}
