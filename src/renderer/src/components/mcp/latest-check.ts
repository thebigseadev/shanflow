// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
type IfLatest = <T>(apply: (value: T) => void) => (value: T) => void

export interface LatestCheck {
  start(): IfLatest
  join(): IfLatest
  current(): number
}

export function latestCheck(): LatestCheck {
  let latest = 0
  const join = (): IfLatest => {
    const mine = latest
    return (apply) => (value) => {
      if (mine === latest) apply(value)
    }
  }
  return {
    start: () => {
      latest++
      return join()
    },
    join,
    current: () => latest
  }
}
