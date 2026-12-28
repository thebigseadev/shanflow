// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lstat, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { mainT } from '../i18n/main-translator'

export async function ignorePaths(root: string, paths: string[]): Promise<void> {
  const rel = paths
    .map((p) => p.replace(/\\/g, '/').replace(/\/+$/, ''))
    .filter((p) => p && !p.startsWith('/') && !/^[A-Za-z]:/.test(p) && !p.split('/').includes('..'))
  if (rel.length === 0) return
  const patterns: string[] = []
  for (const p of rel) {
    let isDir = false
    try {
      isDir = (await stat(join(root, p))).isDirectory()
    } catch {
    }
    patterns.push(isDir ? `/${p}/` : `/${p}`)
  }
  const file = join(root, '.gitignore')
  if ((await lstat(file).catch(() => undefined))?.isSymbolicLink()) throw new Error(mainT().t('main.gitignore.isLink'))
  let existing = ''
  try {
    existing = await readFile(file, 'utf8')
  } catch {
  }
  const have = new Set(existing.split('\n').map((l) => l.trim()))
  const fresh = [...new Set(patterns)].filter((l) => !have.has(l))
  if (fresh.length === 0) return
  const head = existing === '' || existing.endsWith('\n') ? existing : `${existing}\n`
  await writeFile(file, `${head}${fresh.join('\n')}\n`)
}
