// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, useContext } from 'react'

export const WindowOfContext = createContext('')

export function WindowOf(): React.JSX.Element | null {
  const name = useContext(WindowOfContext)
  return name ? <span className="tw-of"> — {name}</span> : null
}
