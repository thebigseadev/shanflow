// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, posix, resolve, win32 } from 'node:path'
import { logger } from '../platform/logger'
import { movedShellEnv } from '../platform/moved-shell'
import { CodexUnavailableError } from './errors'
import { oursOrTheirs, type OwnCodexPaths } from './own-binary'
import type { CodexLaunchSpec } from './server/supervisor'
import {
  CODEX_TESTED_MAX,
  compareVersions,
  versionAccepted,
  versionInText,
  versionPolicyFromEnv,
  versionSkew,
  versionStanding,
  type VersionPolicy
} from './version'

export type BinarySource = 'env' | 'setting' | 'codex-app' | 'path' | 'override' | 'managed' | 'bundled' | 'updated'

export interface CodexBinary {
  path: string
  version: string
  source: BinarySource
  pathDir?: string | undefined
}

export interface LayoutManifest {
  version?: string | undefined
  pathDir?: string | undefined
}

export interface ResolveDeps {
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
  home: string
  exists(path: string): boolean
  probeVersion(path: string): Promise<string | undefined>
  readManifest(binaryPath: string): LayoutManifest | undefined
}

export interface LaunchOverrides {
  binary?: string | undefined
  settingBinary?: string | undefined
  managedBinaries?: readonly string[] | undefined
  bundledBinary?: string | undefined
  extraArgs?: string[] | undefined
  baseEnv?: NodeJS.ProcessEnv | undefined
  env?: Record<string, string> | undefined
  loginEnv?: (() => Promise<NodeJS.ProcessEnv>) | undefined
  versionPolicy?: VersionPolicy | undefined
  idle?: IdleDelays | undefined
}

export interface IdleDelays {
  serverMs?: number | undefined
  threadMs?: number | undefined
}

const log = logger('codex/env')

export const CODEX_CLIENT_NAME = 'shanflow'
export const CODEX_DEV_CLIENT_NAME = 'shanflow_dev'
export const OWN_ORIGINATORS: ReadonlySet<string> = new Set([CODEX_CLIENT_NAME, CODEX_DEV_CLIENT_NAME])

export const codexClientName = (dev: boolean): string => (dev ? CODEX_DEV_CLIENT_NAME : CODEX_CLIENT_NAME)

export const ANALYTICS_OFF = 'analytics.enabled=false'
const SERVER_ARGS = ['app-server', '-c', ANALYTICS_OFF]
const REMOTE_SWITCHES_OFF = ['-c', 'features.statsig_gates=false']
const REMOTE_SWITCHES_FROM = '0.177.3'
const NO_LOGIN_SHELLS = ['-c', 'allow_login_shell=false']
const CODEX_OWN_SETTING = /^(?:CODEX|OPENAI)_/
const ORIGINATOR_ENV = 'CODEX_INTERNAL_ORIGINATOR_OVERRIDE'
const APP_BUNDLE_CLI = 'Contents/Resources/codex-cli/bin/codex'
const CODEX_APP_CLI = `Codex.app/${APP_BUNDLE_CLI}`
const APP_BUNDLE = /\.app\/?$/i
const LAYOUT_MANIFEST = 'codex-package.json'
const LAYOUT_PATH_DIR = 'codex-path'
const PATH_FLOOR = ['/usr/local/bin', '/opt/homebrew/bin']
const SCRUBBED_KEY_PREFIXES = ['CLAUDE_CODE_', 'ANTHROPIC_', 'ELECTRON_']
const VERSION_PROBE_TIMEOUT_MS = 5_000

export function launchVersionPolicy(overrides: LaunchOverrides = {}): VersionPolicy {
  return overrides.versionPolicy ?? versionPolicyFromEnv(process.env)
}

export async function resolveCodexBinary(
  deps: Partial<ResolveDeps> = {},
  policyOverride?: VersionPolicy,
  settingBinary?: string,
  own: OwnCodexPaths = {}
): Promise<CodexBinary> {
  const resolved: ResolveDeps = { ...defaultResolveDeps(), ...deps }
  const policy = policyOverride ?? versionPolicyFromEnv(resolved.env)
  const explicit = resolved.env.CCUI_CODEX_BIN
  if (explicit) return explicitBinary(explicit, 'env', policy, resolved)
  if (settingBinary) return explicitBinary(settingBinary, 'setting', policy, resolved)
  const chosen = own.bundled ? await oursOrTheirs(own, discoveryCandidates(resolved), policy, resolved) : undefined
  if (chosen) return { ...chosen, pathDir: layoutPathDir(chosen.path, resolved) }
  return discoverBinary(policy, resolved, own.copies ?? [])
}

async function withoutMovingShells(given: LaunchOverrides): Promise<LaunchOverrides> {
  const moved = given.loginEnv && movedShellEnv(await given.loginEnv())
  if (!moved) return given
  log.info('the login profile changes folder: Codex runs commands without login shells')
  const forCommands = Object.fromEntries(Object.entries(moved).filter(([key]) => !CODEX_OWN_SETTING.test(key)))
  return { ...given, baseEnv: { ...(given.baseEnv ?? process.env), ...forCommands }, extraArgs: [...NO_LOGIN_SHELLS, ...(given.extraArgs ?? [])] }
}

export async function resolveLaunchSpec(given: LaunchOverrides = {}): Promise<CodexLaunchSpec> {
  const overrides = await withoutMovingShells(given)
  const policy = launchVersionPolicy(overrides)
  const deps = launchResolveDeps(overrides)
  const binary = overrides.binary
    ? await explicitBinary(overrides.binary, 'override', policy, deps)
    : await resolveCodexBinary(deps, policy, overrides.settingBinary, { bundled: overrides.bundledBinary, copies: overrides.managedBinaries })
  return buildLaunchSpec(binary, overrides)
}

function launchResolveDeps(overrides: LaunchOverrides): ResolveDeps {
  const env = { ...(overrides.baseEnv ?? process.env), ...overrides.env }
  return { ...defaultResolveDeps(), probeVersion: (path) => probeCodexVersion(path, env) }
}

export function buildLaunchSpec(binary: CodexBinary, overrides: LaunchOverrides = {}): CodexLaunchSpec {
  const base = codexSpawnEnv(overrides.baseEnv ?? process.env, binary)
  const env: Record<string, string> = { ...base, [ORIGINATOR_ENV]: CODEX_CLIENT_NAME, ...overrides.env }
  const switchesOff = compareVersions(binary.version, REMOTE_SWITCHES_FROM) >= 0 ? REMOTE_SWITCHES_OFF : []
  const args = [...SERVER_ARGS, ...switchesOff, ...(overrides.extraArgs ?? [])]
  return { binary: binary.path, args, env, cwd: env.HOME ?? homedir(), source: binary.source, version: binary.version }
}

export function codexSpawnEnv(base: NodeJS.ProcessEnv, binary: CodexBinary, platform = process.platform): Record<string, string> {
  const env: Record<string, string> = {}
  const nameOf = (key: string): string => (platform === 'win32' && key.toUpperCase() === 'PATH' ? 'PATH' : key)
  for (const [key, value] of Object.entries(base)) if (value !== undefined && !isScrubbedKey(key)) env[nameOf(key)] = value
  env.PATH = spawnPath(env.PATH, binary.pathDir, platform)
  env.HOME = base.HOME || homedir()
  return env
}

async function explicitBinary(
  given: string,
  source: 'env' | 'setting' | 'override',
  policy: VersionPolicy,
  deps: ResolveDeps
): Promise<CodexBinary> {
  const path = source === 'setting' && APP_BUNDLE.test(given) ? join(given, APP_BUNDLE_CLI) : given
  const found = { path, source }
  const label = source === 'env' ? `CCUI_CODEX_BIN=${path}` : path
  if (!deps.exists(path)) throw new CodexUnavailableError('not-found', `${label} does not exist`, found)
  const version = await deps.probeVersion(path)
  if (version && !versionAccepted(version, policy)) throw new CodexUnavailableError('version', version, found)
  return { path, version: version ?? 'unknown', source, pathDir: layoutPathDir(path, deps) }
}

async function discoverBinary(policy: VersionPolicy, deps: ResolveDeps, managed: readonly string[]): Promise<CodexBinary> {
  const newer: CodexBinary[] = []
  let refused: CodexUnavailableError | undefined
  let refusedNewer = false
  for (const candidate of discoveryCandidates(deps)) {
    if (!deps.exists(candidate.path)) continue
    const version = (await deps.probeVersion(candidate.path)) ?? 'unknown'
    if (versionStanding(version) === 'tested') return { ...candidate, version, pathDir: layoutPathDir(candidate.path, deps) }
    if (versionAccepted(version, policy)) {
      newer.push({ ...candidate, version })
      continue
    }
    const refusal = new CodexUnavailableError('version', version, candidate)
    if (versionStanding(version) === 'older') refused ??= refusal
    else if (!refusedNewer) {
      refused = refusal
      refusedNewer = true
    }
    log.warn(`skipping ${candidate.path}: version ${version} is outside the supported range`)
  }
  const closest = closestToTested(newer)
  if (closest) {
    log.info(`no candidate in the tested window; using ${closest.path} ${closest.version}, newer than tested ${CODEX_TESTED_MAX}`)
    return { ...closest, pathDir: layoutPathDir(closest.path, deps) }
  }
  const own = refusedNewer ? undefined : await managedBinary(managed, deps)
  if (own) return own
  throw refused ?? new CodexUnavailableError('not-found', 'no codex binary in Codex.app or on PATH')
}

async function managedBinary(paths: readonly string[], deps: ResolveDeps): Promise<CodexBinary | undefined> {
  for (const path of paths) {
    if (!deps.exists(path)) continue
    const version = (await deps.probeVersion(path)) ?? 'unknown'
    if (versionStanding(version) === 'tested') return { path, version, source: 'managed', pathDir: layoutPathDir(path, deps) }
  }
  return undefined
}

function closestToTested(found: readonly CodexBinary[]): CodexBinary | undefined {
  return [...found].sort((a, b) => versionSkew(a.version) - versionSkew(b.version) || compareVersions(a.version, b.version))[0]
}

function discoveryCandidates(deps: ResolveDeps): Array<{ path: string; source: BinarySource }> {
  const app =
    deps.platform === 'darwin' ? [join('/Applications', CODEX_APP_CLI), join(deps.home, 'Applications', CODEX_APP_CLI)] : []
  const exe = deps.platform === 'win32' ? 'codex.exe' : 'codex'
  const onPath = (deps.env.PATH ?? '').split(deps.platform === 'win32' ? ';' : ':').filter(Boolean)
  const candidates = [
    ...app.map((path) => ({ path, source: 'codex-app' as const })),
    ...onPath.map((dir) => ({ path: join(dir, exe), source: 'path' as const }))
  ]
  return candidates.filter((c, i) => candidates.findIndex((o) => o.path === c.path) === i)
}

function defaultResolveDeps(): ResolveDeps {
  return {
    env: process.env,
    platform: process.platform,
    home: homedir(),
    exists: existsSync,
    probeVersion: probeCodexVersion,
    readManifest: readLayoutManifest
  }
}

async function probeCodexVersion(path: string, env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  return readLayoutManifest(path)?.version ?? (await cliVersion(path, env))
}

function readLayoutManifest(binaryPath: string): LayoutManifest | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(layoutEntry(binaryPath, LAYOUT_MANIFEST), 'utf8'))
    const { layoutVersion, version, pathDir } = manifest as { layoutVersion?: unknown; version?: unknown; pathDir?: unknown }
    return layoutVersion === 1 ? { version: nonEmptyString(version), pathDir: nonEmptyString(pathDir) } : undefined
  } catch {
    return undefined
  }
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function cliVersion(binaryPath: string, env: NodeJS.ProcessEnv): Promise<string | undefined> {
  return new Promise((done) => {
    execFile(binaryPath, ['--version'], { timeout: VERSION_PROBE_TIMEOUT_MS, env }, (err, stdout) => {
      done(err ? undefined : versionInText(stdout))
    })
  })
}

function layoutPathDir(binaryPath: string, deps: ResolveDeps): string | undefined {
  const named = deps.readManifest(binaryPath)?.pathDir
  const dir = layoutEntry(binaryPath, named ?? LAYOUT_PATH_DIR)
  if (deps.exists(dir)) return dir
  if (named) log.warn(`layout pathDir ${dir} named by ${LAYOUT_MANIFEST} is missing; spawning without it on PATH`)
  return undefined
}

function layoutEntry(binaryPath: string, entry: string): string {
  return resolve(dirname(binaryPath), '..', entry)
}

function isScrubbedKey(key: string): boolean {
  return key === '__CFBundleIdentifier' || SCRUBBED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function spawnPath(current: string | undefined, pathDir: string | undefined, platform: NodeJS.Platform): string {
  const { delimiter } = platform === 'win32' ? win32 : posix
  const dirs = (current ?? '').split(delimiter).filter((d) => d && d !== pathDir)
  const floor = platform === 'win32' ? [] : PATH_FLOOR.filter((d) => !dirs.includes(d))
  return [...(pathDir ? [pathDir] : []), ...dirs, ...floor].join(delimiter)
}
