// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extensionIds } from './extension-ids'
import type { Computer } from './installed-browsers'
import { HOST_BROWSERS, type HostBrowser } from './native-host/browsers'
import type { ProfileRecord } from './profile-book'
import { menuNames } from './profile-menu-names'

const EXT_ID = /^[0-9a-f-]{36}$/
const DATA_FILE = /\.(log|ldb)$/

interface Asked {
  id: string
  extId: string
}

export async function ownProfileNames(rows: readonly ProfileRecord[], computer: Computer): Promise<Record<string, string>> {
  const found = await Promise.all(HOST_BROWSERS.map((browser) => namesIn(dataDir(browser, computer), askedOf(rows, browser))))
  return Object.assign({}, ...found) as Record<string, string>
}

function askedOf(rows: readonly ProfileRecord[], browser: HostBrowser): Asked[] {
  return rows.flatMap(({ id, extId, name, browser: of }) => (of === browser.name && !name && extId && EXT_ID.test(extId) ? [{ id, extId }] : []))
}

function dataDir(browser: HostBrowser, { platform, home, env }: Computer): string | undefined {
  if (platform === 'darwin') return join(home, browser.macDir)
  const local = platform === 'win32' ? env['LOCALAPPDATA'] : undefined
  return local && join(local, browser.winDir)
}

async function namesIn(root: string | undefined, asked: Asked[]): Promise<Record<string, string>> {
  if (!root || !asked.length) return {}
  const folders = await Promise.all((await listed(root)).map(async (folder) => ({ folder, stored: await storedIn(join(root, folder)) })))
  const placed = asked.flatMap(({ id, extId }) => {
    const [mine, copy] = folders.filter(({ stored }) => stored.some((file) => file.includes(extId)))
    return mine && !copy ? [{ id, folder: mine.folder }] : []
  })
  if (!placed.length) return {}
  const names = await localNames(root)
  return Object.fromEntries(placed.map(({ id, folder }) => [id, names[folder] ?? '']).filter(([, name]) => name))
}

async function storedIn(profileDir: string): Promise<Buffer[]> {
  const perExtension = extensionIds().map(async (extension) => {
    const dir = join(profileDir, 'Local Extension Settings', extension)
    const files = (await listed(dir)).filter((file) => DATA_FILE.test(file))
    return Promise.all(files.map((file) => readFile(join(dir, file)).catch(() => Buffer.alloc(0))))
  })
  return (await Promise.all(perExtension)).flat()
}

async function localNames(root: string): Promise<Record<string, string>> {
  try {
    const state = JSON.parse(await readFile(join(root, 'Local State'), 'utf8')) as { profile: { info_cache: Record<string, Record<string, unknown>> } }
    return menuNames(state.profile.info_cache)
  } catch {
    return {}
  }
}

const listed = (dir: string): Promise<string[]> => readdir(dir).catch(() => [])
