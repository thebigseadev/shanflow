// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const LATE_WRITE_MS = 1_000
const POLL_MS = 50

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function watchSwitches(readOff: () => string[], enabled: boolean): (names: string[]) => Promise<string[]> {
  const before = new Set(readOff())
  const canChange = (name: string): boolean => before.has(name) === enabled
  return async (names) => {
    const unsaved = (): string[] => {
      const off = new Set(readOff())
      return names.filter((n) => off.has(n) === before.has(n))
    }
    const deadline = Date.now() + LATE_WRITE_MS
    let left = unsaved()
    while (left.some(canChange) && Date.now() < deadline) {
      await delay(POLL_MS)
      left = unsaved()
    }
    return left
  }
}
