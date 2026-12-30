// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext } from 'react'
import type { PlacementMode } from './mode'

export const CloseReachContext = createContext<(at: PlacementMode) => string | undefined>(() => undefined)
