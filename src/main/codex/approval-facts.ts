// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'node:os'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { callValues, valueText, type CallValue } from '@shared/card-values'
import type { DangerKind, McpCallFacts, RequestedAccess } from '@shared/protocol'
import type { AdditionalFileSystemPermissions } from './server/protocol/v2/AdditionalFileSystemPermissions'
import type { CommandExecutionRequestApprovalParams } from './server/protocol/v2/CommandExecutionRequestApprovalParams'
import type { FileSystemPath } from './server/protocol/v2/FileSystemPath'
import type { FileSystemSpecialPath } from './server/protocol/v2/FileSystemSpecialPath'
import type { RequestPermissionProfile } from './server/protocol/v2/RequestPermissionProfile'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const SCOPED_KINDS: ReadonlySet<string | undefined> = new Set([undefined, 'command', 'writeStdin'])

export const onceOnly = (p: Pick<CommandExecutionRequestApprovalParams, 'kind'>): boolean => !SCOPED_KINDS.has(p.kind)

export function relativeCwd(cwd: string, sessionCwd: string): string {
  const absolute = resolve(sessionCwd, cwd)
  const rel = relative(sessionCwd, absolute)
  if (rel === '') return '.'
  const outside = rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)
  return outside ? absolute : `./${rel}`
}

const withSubpath = (base: string, subpath: string | null): string => (subpath ? `${base}/${subpath}` : base)

function specialLabel(special: FileSystemSpecialPath): string {
  switch (special.kind) {
    case 'root':
      return 'the whole disk'
    case 'minimal':
      return 'basic system paths'
    case 'project_roots':
      return withSubpath('the project folders', special.subpath)
    case 'tmpdir':
      return 'the temp folder'
    case 'slash_tmp':
      return '/tmp'
    case 'unknown':
      return withSubpath(special.path, special.subpath)
  }
}

function pathLabel(path: FileSystemPath, cwd: string): string {
  if (path.type === 'path') return relativeCwd(path.path, cwd)
  if (path.type === 'glob_pattern') return `files matching ${path.pattern}`
  return specialLabel(path.value)
}

const isWithin = (path: string, dir: string): boolean =>
  path === dir || path.startsWith(dir.endsWith(sep) ? dir : `${dir}${sep}`)

function writesSystem(path: string): boolean {
  const home = homedir()
  const expanded = path === '~' || path.startsWith('~/') ? `${home}${path.slice(1)}` : path
  const p = expanded.replace(/(.)[\\/]+$/, '$1')
  return isWithin(home, p) || isWithin(p, '/etc')
}

const isSystemWide = (path: FileSystemPath): boolean =>
  (path.type === 'special' && (path.value.kind === 'root' || path.value.kind === 'minimal')) ||
  (path.type === 'path' && writesSystem(path.path))

export const hasFileSystem = (fs: AdditionalFileSystemPermissions | null): fs is AdditionalFileSystemPermissions =>
  fs !== null && Boolean(fs.read?.length || fs.write?.length || fs.entries?.length)

export const networkOnly = (p: RequestPermissionProfile): boolean => !hasFileSystem(p.fileSystem) && p.network?.enabled === true

type AccessList = 'read' | 'write' | 'deny'

export function accessOf(
  fs: AdditionalFileSystemPermissions | null,
  network: boolean,
  cwd: string
): { access: RequestedAccess; danger?: DangerKind } {
  const lists: Record<AccessList, Set<string>> = { read: new Set(), write: new Set(), deny: new Set() }
  let outside = false
  for (const p of fs?.read ?? []) lists.read.add(relativeCwd(p, cwd))
  for (const p of fs?.write ?? []) {
    lists.write.add(relativeCwd(p, cwd))
    outside ||= writesSystem(p)
  }
  for (const entry of fs?.entries ?? []) {
    lists[entry.access].add(pathLabel(entry.path, cwd))
    outside ||= entry.access === 'write' && isSystemWide(entry.path)
  }
  const access: RequestedAccess = {
    ...(network ? { network: true } : {}),
    ...(lists.read.size ? { read: [...lists.read] } : {}),
    ...(lists.write.size ? { write: [...lists.write] } : {}),
    ...(lists.deny.size ? { deny: [...lists.deny] } : {})
  }
  return { access, ...(outside ? { danger: 'writes-outside-project' as const } : {}) }
}

function displayParam(entry: unknown): (CallValue & { key: unknown }) | undefined {
  if (!isRecord(entry)) return undefined
  const name = typeof entry.display_name === 'string' ? entry.display_name : entry.name
  return typeof name === 'string' ? { key: entry.name, name, value: valueText(entry.value) } : undefined
}

export function mcpParams(meta: unknown): McpCallFacts['params'] {
  if (!isRecord(meta)) return undefined
  const display = Array.isArray(meta.tool_params_display) ? meta.tool_params_display.flatMap((entry) => displayParam(entry) ?? []) : []
  const params = isRecord(meta.tool_params)
    ? callValues(meta.tool_params).map(({ name, value }) => ({ name: display.find((d) => d.key === name)?.name ?? name, value }))
    : display.map(({ name, value }) => ({ name, value }))
  return params.length ? params : undefined
}
