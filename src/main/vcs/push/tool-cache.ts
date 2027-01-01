// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const TTL_MS = 60_000

const cache = new Map<string, { val: boolean; at: number }>()

export async function cached(key: string, probe: () => Promise<boolean>): Promise<boolean> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.val
  const val = await probe()
  cache.set(key, { val, at: Date.now() })
  return val
}

export const clearGhCache = (): void => cache.clear()
