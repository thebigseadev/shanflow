// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const HTTP_CACHE_MAX = 128 * 1024 * 1024

interface Switches {
  hasSwitch(name: string): boolean
  appendSwitch(name: string, value: string): void
}

export function capHttpCaches(switches: Switches): void {
  if (!switches.hasSwitch('disk-cache-size')) switches.appendSwitch('disk-cache-size', String(HTTP_CACHE_MAX))
}
