// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, stat } from 'fs/promises'
import { join } from 'path'

const CODE_CACHE_MAX = 64 * 1024 * 1024

export async function clearLargeCodeCaches(
  sessionData: string,
  clear: (partition: string | null) => Promise<void>,
  maxBytes = CODE_CACHE_MAX
): Promise<void> {
  const partitions = await readdir(join(sessionData, 'Partitions')).catch((): string[] => [])
  if ((await bytesIn(join(sessionData, 'Code Cache'))) > maxBytes) await clear(null)
  for (const name of partitions) {
    if ((await bytesIn(join(sessionData, 'Partitions', name, 'Code Cache'))) > maxBytes) await clear(`persist:${name}`)
  }
}

async function bytesIn(dir: string): Promise<number> {
  let total = 0
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name)
    total += entry.isDirectory() ? await bytesIn(path) : await stat(path).then((s) => s.size, () => 0)
  }
  return total
}
