// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'node:child_process'
import { join } from 'node:path'

const PACKAGES_KEY = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages'
const PACKAGE_PREFIX = 'OpenAI.Codex_'
const STORE_CLI = ['app', 'resources', 'codex.exe'] as const
const MAX_PACKAGES = 4
const REG_TIMEOUT_MS = 3_000
const ROOT_VALUE = /^\s*PackageRootFolder\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m

export type RegRunner = (args: readonly string[]) => Promise<string>

export function storePackageKeys(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('HKEY_') && (line.split('\\').pop() ?? '').startsWith(PACKAGE_PREFIX))
    .slice(0, MAX_PACKAGES)
}

export function packageRoot(stdout: string): string | undefined {
  return ROOT_VALUE.exec(stdout)?.[1]
}

export async function codexStoreBinaries(platform: NodeJS.Platform = process.platform, reg: RegRunner = regQuery): Promise<string[]> {
  if (platform !== 'win32') return []
  const keys = storePackageKeys(await reg(['query', PACKAGES_KEY, '/f', PACKAGE_PREFIX, '/k']))
  const roots = await Promise.all(keys.map(async (key) => packageRoot(await reg(['query', key, '/v', 'PackageRootFolder']))))
  return roots.filter((root): root is string => root !== undefined).map((root) => join(root, ...STORE_CLI))
}

function regQuery(args: readonly string[]): Promise<string> {
  return new Promise((done) => {
    execFile('reg.exe', [...args], { timeout: REG_TIMEOUT_MS, windowsHide: true }, (err, stdout) => done(err ? '' : stdout))
  })
}
