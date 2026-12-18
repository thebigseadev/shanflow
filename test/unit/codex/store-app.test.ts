// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveCodexBinary, type ResolveDeps } from '../../../src/main/codex/env'
import { CodexUnavailableError } from '../../../src/main/codex/errors'
import { codexStoreBinaries, packageRoot, storePackageKeys } from '../../../src/main/codex/store-app'

const ROOT_KEY = 'HKEY_CURRENT_USER\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages'
const PKG = 'OpenAI.Codex_26.1212.4238.0_x64__2p2nqsd0c76g0'
const PKG_ROOT = 'C:\\Program Files\\WindowsApps\\' + PKG
const STORE_CLI = join(PKG_ROOT, 'app', 'resources', 'codex.exe')

const listing = [
  '',
  `${ROOT_KEY}\\${PKG}`,
  `${ROOT_KEY}\\OpenAI.CodexPrimaryRuntime.v26-1210-742-0_26.1210.742.0_x64__3k8sg7r9htsxt`,
  `${ROOT_KEY}\\Microsoft.WindowsTerminal_1.21.0.0_x64__8wekyb3d8bbwe`,
  'End of search: 3 match(es) found.',
  ''
].join('\r\n')

const values = ['', `${ROOT_KEY}\\${PKG}`, `    PackageRootFolder    REG_SZ    ${PKG_ROOT}`, ''].join('\r\n')

describe('storePackageKeys', () => {
  it('keeps only OpenAI.Codex package keys, not the runtime or other apps', () => {
    expect(storePackageKeys(listing)).toEqual([`${ROOT_KEY}\\${PKG}`])
  })

  it('returns nothing for empty or unrelated output', () => {
    expect(storePackageKeys('')).toEqual([])
    expect(storePackageKeys('ERROR: The system was unable to find the specified registry key or value.')).toEqual([])
  })
})

describe('packageRoot', () => {
  it('reads PackageRootFolder', () => {
    expect(packageRoot(values)).toBe(PKG_ROOT)
  })

  it('is undefined when the value is missing', () => {
    expect(packageRoot(`${ROOT_KEY}\\${PKG}\r\n    DisplayName    REG_SZ    Codex`)).toBeUndefined()
  })
})

describe('codexStoreBinaries', () => {
  const runner = (calls: string[][]) => async (args: readonly string[]): Promise<string> => {
    calls.push([...args])
    return args.includes('/k') ? listing : values
  }

  it('finds the CLI shipped inside the Codex Store app on Windows', async () => {
    const calls: string[][] = []
    expect(await codexStoreBinaries('win32', runner(calls))).toEqual([STORE_CLI])
    expect(calls).toHaveLength(2)
  })

  it('does not query the registry on other platforms', async () => {
    const calls: string[][] = []
    expect(await codexStoreBinaries('darwin', runner(calls))).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('returns nothing when reg.exe fails', async () => {
    expect(await codexStoreBinaries('win32', async () => '')).toEqual([])
  })
})

describe('resolveCodexBinary on Windows with only the Store app installed', () => {
  const deps = (store: string[]): Partial<ResolveDeps> => ({
    env: { PATH: 'C:\\Windows\\System32' },
    platform: 'win32',
    home: 'C:\\Users\\tester',
    exists: (p) => p === STORE_CLI,
    probeVersion: async (p) => (p === STORE_CLI ? '0.178.0-alpha.5' : undefined),
    readManifest: () => undefined,
    storeBinaries: async () => store
  })

  it('uses the Store CLI and labels it as the Codex app', async () => {
    const found = await resolveCodexBinary(deps([STORE_CLI]))
    expect(found.path).toBe(STORE_CLI)
    expect(found.source).toBe('codex-app')
    expect(found.version).toBe('0.178.0-alpha.5')
  })

  it('still reports not-found when there is no Store app either', async () => {
    await expect(resolveCodexBinary(deps([]))).rejects.toBeInstanceOf(CodexUnavailableError)
  })
})
