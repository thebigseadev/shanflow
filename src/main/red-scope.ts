// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lstatSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import type { CommandShell, DangerKind } from '@shared/protocol'
import { shellOf, singleQuotesHold } from './command-shell'
import { deleteTargets, mentionsDelete, namedPaths, namesGit } from './delete-paths'
import { isInsideAnotherRepo, type HoldsRepo } from './nested-repo'
import { onUnknownComputer } from './platform/other-computer'
import type { ToolPermissionRequest } from './ports'
import { everyShellDanger } from './tool-danger'

export type RedScope = 'never' | 'folder' | 'exact' | 'acceptEdits'

export type RedRequest = Pick<ToolPermissionRequest, 'input' | 'cwd' | 'deletes' | 'autoUnchecked' | 'approval'> & {
  toolName?: string
  danger: DangerKind
}

export interface RedFolders {
  session: string
  project: string
  home: string
  temps: readonly string[]
}

const TMP = '/tmp'

export const redFolders = (session: string, project: string): RedFolders => ({
  session,
  project,
  home: homedir(),
  temps: process.platform === 'win32' ? [tmpdir()] : [tmpdir(), TMP]
})

const NEVER: ReadonlySet<DangerKind> = new Set([
  'reads-secrets',
  'overwrites-disk',
  'writes-outside-project',
  'changes-design-project',
  'runs-remote-trigger'
])
const KEYS_OR_DISK = /\.(?:ssh|aws)(?![\w-])|\/dev\/r?(?:disk|sd|nvme)|\bdiskutil\s+erase/i
const SHARED_PLACE =
  /^(?:\/[a-z]|[a-z]:)?\/(?:users|home)(?:\/[^/]+)?$|^\/(?:private|volumes|mnt|media)\/[^/]+$/

export function realOf(path: string): string | undefined {
  try {
    return realpathSync.native(path)
  } catch {
    return undefined
  }
}

export const holds = (outer: string, inner: string): boolean =>
  inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep)

export const holdsAnyCase = (outer: string, inner: string): boolean => holds(outer.toLowerCase(), inner.toLowerCase())

function tooBroad(path: string, home: string): boolean {
  const parent = dirname(path)
  if (parent === path || dirname(parent) === parent) return true
  return SHARED_PLACE.test(path.toLowerCase().replaceAll('\\', '/')) || holdsAnyCase(path, home)
}

function isGuarded(path: string, { session, project, home }: RedFolders): boolean {
  const forms = new Set([path, (onUnknownComputer(path, [session, project]) ? undefined : realOf(path)) ?? path])
  const kept = [session, project].flatMap((p) => [p, realOf(p) ?? p])
  return [...forms].some((p) => tooBroad(p, home) || namesGit(p) || kept.some((k) => holdsAnyCase(p, k)))
}

const missing = (err: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '')

export function exists(path: string): boolean | undefined {
  try {
    return !!lstatSync(path)
  } catch (err) {
    return missing(err) ? false : undefined
  }
}

const isBelow = (root: string, path: string): boolean =>
  path !== root && holds(root, path) && !path.slice(root.length).toLowerCase().split(sep).includes('.claude')

interface Roots {
  own: string[]
  temps: string[]
  project: string
}

function coveringRoot(path: string, { own, temps, project }: Roots, holdsRepo: HoldsRepo): string | undefined {
  const parent = onUnknownComputer(path, [...own, ...temps, project]) ? undefined : realOf(dirname(path))
  if (!parent) return undefined
  const place = join(parent, basename(path))
  const there = exists(place)
  const real = there ? realOf(place) : place
  if (there === undefined || !real) return undefined
  const roots = [place, real].some((p) => holdsAnyCase(project, p)) ? own : [...own, ...temps]
  const root = roots.find((r) => isBelow(r, place) && isBelow(r, real))
  return root && !isInsideAnotherRepo(real, root) && !(there && holdsRepo(real)) ? root : undefined
}

function rootsOf({ session, project, home, temps }: RedFolders): Roots {
  const usable = (root: string): string[] => {
    const real = realOf(root)
    if (!real) return []
    return root === TMP || !(tooBroad(root, home) || tooBroad(real, home)) ? [real] : []
  }
  return { own: usable(session), temps: temps.flatMap(usable), project: realOf(project) ?? project }
}

function namedIn({ danger, input, cwd, deletes }: RedRequest, folders: RedFolders): string[] {
  const { command, paths } = input
  if (typeof command === 'string')
    return danger === 'deletes-files' || mentionsDelete(command) ? namedPaths(command, cwd!, folders) : []
  return deletes ?? (Array.isArray(paths) ? paths.map((p) => resolve(folders.session, String(p))) : [])
}

const shellIn = ({ toolName, approval }: RedRequest): CommandShell | undefined => shellOf(toolName, approval?.shell)

function provenDeletes(request: RedRequest): string[] | undefined {
  const { command } = request.input
  if (typeof command !== 'string') return request.deletes
  return singleQuotesHold(shellIn(request)) || !command.includes("'") ? deleteTargets(command) : undefined
}

function writesOrIsCutShort({ approval, deletes }: RedRequest): boolean {
  if (approval?.grantRoot) return true
  if (deletes || approval?.approvalKind !== 'fileChange') return false
  const files = approval.files ?? []
  return (approval.fileCount ?? 0) > files.length || files.some((f) => f.changeType !== 'D')
}

const namesKeysOrDisk = (command: string, shell: CommandShell | undefined): boolean =>
  KEYS_OR_DISK.test(command) || everyShellDanger(command, shell).some((kind) => NEVER.has(kind))

function alwaysAsks(request: RedRequest): boolean {
  const { danger, input, cwd, autoUnchecked, approval } = request
  const command = typeof input.command === 'string' ? input.command : undefined
  if (command !== undefined && (!cwd || namesKeysOrDisk(command, shellIn(request)))) return true
  if (NEVER.has(danger)) return true
  return autoUnchecked === true || approval?.canSession === false || approval?.stdin === true || writesOrIsCutShort(request)
}

export function redScope(request: RedRequest, folders: RedFolders, holdsRepo: HoldsRepo, canSwitch = false): RedScope {
  if (alwaysAsks(request)) return 'never'
  if (namedIn(request, folders).some((path) => isGuarded(path, folders))) return 'never'
  if (request.danger !== 'deletes-files') return 'exact'
  const proven = provenDeletes(request)
  const targets = proven ?? (canSwitch ? deleteTargets(String(request.input.command), request.cwd) : undefined)
  const roots = rootsOf(folders)
  const inside = targets?.map((path) => coveringRoot(path, roots, holdsRepo)) ?? []
  if (!inside.length || inside.includes(undefined)) return 'exact'
  if (canSwitch && inside.every((root) => roots.own.includes(root!))) return 'acceptEdits'
  return proven ? 'folder' : 'exact'
}
