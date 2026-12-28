// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, isAbsolute } from 'node:path'
import { callValues } from '@shared/card-values'
import type { ChangeType, FileChange, PermissionMode } from '@shared/protocol'
import type { ToolPermissionRequest } from '../ports'
import { unknownShell } from '../command-shell'
import { isSecretPath, needsConfirm, shellDanger } from '../tool-danger'
import { absolute, certainPlace, isAway, isFolder, placed, real, shownPath, within } from './folder-paths'
import { arg, decidedDiff, isAppServer } from './step-cards'
import type { ToolDecideParams, ToolDecideResult, ToolRef } from './step-types'

const MAX_LINE = 120

export type ToolClass = 'read' | 'edit' | 'command' | 'workflow' | 'free' | 'web' | 'app' | 'mcp' | 'unknown'

const CLASS_BY_NAME: Record<string, ToolClass> = {
  view_file: 'read',
  list_directory: 'read',
  search_directory: 'read',
  find_file: 'read',
  skill_lookup: 'free',
  lookup_skill: 'free',
  create_file: 'edit',
  edit_file: 'edit',
  delete_file: 'edit',
  move_file: 'edit',
  run_command: 'command',
  run_workflow: 'workflow',
  search_web: 'free',
  generate_image: 'free',
  invoke_subagent: 'free',
  ask_question: 'free',
  exit_plan_mode: 'free',
  enter_plan_mode: 'free',
  read_url_content: 'web'
}

export function classOf(tool: ToolRef): ToolClass {
  if (tool.serverName) return isAppServer(tool.serverName) ? 'app' : 'mcp'
  return CLASS_BY_NAME[tool.name] ?? 'unknown'
}

export interface DecideCtx {
  mode: PermissionMode
  cwd: string
  roots: readonly string[]
  toolUseId?: string | undefined
}

export type Decision =
  | { kind: 'answer'; answer: ToolDecideResult }
  | { kind: 'card'; request: Omit<ToolPermissionRequest, 'signal'> }

const DENY: Decision = { kind: 'answer', answer: { allow: false } }
const ALLOW: Decision = { kind: 'answer', answer: { allow: true } }

type Verdict = 'allow' | 'card' | 'plan'
type Row = Record<PermissionMode, Verdict>

const ALWAYS: Row = { default: 'allow', acceptEdits: 'allow', plan: 'allow', auto: 'allow', bypass: 'allow' }
const GATED: Row = { default: 'card', acceptEdits: 'card', plan: 'plan', auto: 'allow', bypass: 'allow' }

const POLICY: Record<ToolClass, Row> = {
  read: ALWAYS,
  free: ALWAYS,
  app: ALWAYS,
  edit: { ...GATED, acceptEdits: 'allow' },
  command: GATED,
  workflow: GATED,
  web: { ...GATED, plan: 'card' },
  mcp: { ...GATED, auto: 'card' },
  unknown: { ...GATED, auto: 'card' }
}

const isRisky = (command: string): boolean => needsConfirm(shellDanger(command, unknownShell()))

export function commandAutoAllowed(mode: PermissionMode, command: string): boolean {
  return POLICY.command[mode] === 'allow' && !(mode === 'auto' && isRisky(command))
}

export function decide(p: ToolDecideParams, ctx: DecideCtx): Decision {
  const cls = classOf(p.tool)
  switch (verdictOf(p.tool, cls, ctx)) {
    case 'plan':
      return DENY
    case 'card':
      return { kind: 'card', request: cardRequest(p, ctx, cls) }
    default:
      return ALLOW
  }
}

function verdictOf(tool: ToolRef, cls: ToolClass, ctx: DecideCtx): Verdict {
  const verdict = POLICY[cls][ctx.mode]
  if (verdict !== 'allow' || ctx.mode === 'bypass') return verdict
  if (cls === 'command') return commandAutoAllowed(ctx.mode, arg(tool, 'command')) ? 'allow' : 'card'
  if (cls === 'read') return readsSecret(tool, ctx) || (ctx.mode !== 'auto' && !inRoots(tool, ctx)) ? 'card' : 'allow'
  return cls === 'edit' && (!inRoots(tool, ctx) || (ctx.mode === 'auto' && isDelete(tool))) ? 'card' : verdict
}

const isDelete = (tool: ToolRef): boolean => tool.name === 'delete_file'

const placeOf = (tool: ToolRef): string => arg(tool, 'path') || arg(tool, 'dir')

const placesOf = (tool: ToolRef): string[] => [placeOf(tool), destinationOf(tool), ...(tool.also ?? []).map(placeOf)].filter(Boolean)

function readsSecret(tool: ToolRef, ctx: DecideCtx): boolean {
  return placesOf(tool).some((path) => {
    const place = isAway(path, ctx.roots) ? absolute : placed
    return [absolute(path, ctx.cwd), place(path, ctx.cwd)].some((p) => isSecretPath(p))
  })
}

function inRoots(tool: ToolRef, ctx: DecideCtx): boolean {
  const paths = placesOf(tool).map((p) => (isAway(p, ctx.roots) ? undefined : certainPlace(p, ctx.cwd)))
  return paths.length > 0 && paths.every((p) => p !== undefined && ctx.roots.some((root) => within(real(root), p)))
}

const destinationOf = (tool: ToolRef): string => (typeof tool.args.destination === 'string' ? tool.args.destination : '')

const clip = (text: string): string => (text.length > MAX_LINE ? `${text.slice(0, MAX_LINE - 1)}…` : text)

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

type CardRequest = Omit<ToolPermissionRequest, 'signal'>
type CardBase = Pick<ToolPermissionRequest, 'toolUseId'>

function cardRequest(p: ToolDecideParams, ctx: DecideCtx, cls: ToolClass): CardRequest {
  const base = ctx.toolUseId ? { toolUseId: ctx.toolUseId } : {}
  switch (cls) {
    case 'command':
      return commandRequest(p.tool, base, ctx.cwd)
    case 'edit':
      return editRequest(p.tool, base, ctx.cwd)
    case 'read':
      return readRequest(p.tool, base, ctx)
    case 'workflow':
      return workflowRequest(p.tool, base)
    case 'web': {
      const url = arg(p.tool, 'url')
      const host = hostOf(url)
      return { ...base, toolName: 'WebFetch', input: { url, host }, approval: { approvalKind: 'network', summary: host, detail: url } }
    }
    default:
      return mcpRequest(p.tool, base)
  }
}

function commandRequest(t: ToolRef, base: CardBase, root: string): CardRequest {
  const command = arg(t, 'command')
  const shell = unknownShell()
  const danger = shellDanger(command, shell)
  const cwd = typeof t.args.Cwd === 'string' && isAbsolute(t.args.Cwd) ? t.args.Cwd : ''
  const shownCwd = cwd && cwd !== root ? shownPath(cwd, root) || '.' : undefined
  const approval = { approvalKind: 'command' as const, summary: clip(`$ ${command}`), detail: `$ ${command}`, ...(shell ? { shell } : {}), ...(shownCwd ? { cwd: shownCwd } : {}), ...(t.args.BypassSandbox === true ? { outsideSandbox: true } : {}) }
  return { ...base, toolName: 'Bash', input: { command }, ...(danger ? { danger } : {}), ...(cwd ? { cwd } : {}), approval }
}

function readRequest(t: ToolRef, base: CardBase, ctx: DecideCtx): CardRequest {
  if (!placeOf(t)) return mcpRequest(t, base)
  const away = isAway(placeOf(t), ctx.roots)
  const read = [...new Set(placesOf(t).map((p) => (isAway(p, ctx.roots) ? undefined : certainPlace(p, ctx.cwd)) ?? p))]
  const path = read[0]!
  const isDir = away ? !arg(t, 'path') : isFolder(path, !arg(t, 'path'))
  const summary = read.length > 1 ? `Read ${read.length} files` : `Read ${basename(path)}`
  const approval = { approvalKind: 'permissions' as const, summary, detail: read.join('\n'), access: { read } }
  const danger = readsSecret(t, ctx) ? { danger: 'reads-secrets' as const } : {}
  return { ...base, toolName: isDir ? 'Search' : 'Read', input: { file_path: path }, ...danger, approval }
}

function workflowRequest(t: ToolRef, base: CardBase): CardRequest {
  const text = (k: string): string => (typeof t.args[k] === 'string' ? (t.args[k] as string) : '')
  return { ...base, toolName: 'Workflow', input: { description: text('Description'), script: text('Script') || text('ScriptPath') } }
}

const FILE_OPS: Record<string, { verb: string; changeType?: ChangeType }> = {
  create_file: { verb: 'Write' },
  delete_file: { verb: 'Delete', changeType: 'D' },
  move_file: { verb: 'Move', changeType: 'R' }
}

function changedFiles(t: ToolRef, root: string): FileChange[] {
  const files = new Map<string, FileChange>()
  const keyOf = (path: string): string => shownPath(path.includes('..') ? path : absolute(path, root), root)
  const moved = destinationOf(t)
  for (const one of [t, ...(t.also ?? [])]) {
    const key = keyOf(arg(one, 'path'))
    if (one !== t && moved && key === keyOf(moved)) continue
    const diff = decidedDiff(one, root)
    const changeType = FILE_OPS[one.name]?.changeType ?? diff.changeType
    const seen = files.get(key)
    files.set(key, seen ? withMore(seen, diff) : { ...diff, changeType })
  }
  return [...files.values()]
}

function withMore(file: FileChange, more: FileChange): FileChange {
  const truncated = file.truncated || more.truncated
  return { ...file, hunks: [...file.hunks, ...more.hunks], additions: file.additions + more.additions, deletions: file.deletions + more.deletions, ...(truncated ? { truncated } : {}) }
}

function editRequest(t: ToolRef, base: CardBase, root: string): CardRequest {
  const files = changedFiles(t, root)
  const [first, ...rest] = files.map((f) => f.path)
  const dest = destinationOf(t)
  const verb = FILE_OPS[t.name]?.verb ?? 'Edit'
  const summary = rest.length ? `${verb === 'Delete' ? verb : 'Edit'} ${files.length} files` : `${verb} ${files[0]!.fileName}`
  const detail = [dest ? `${first} → ${dest}` : first, ...rest].join(', ')
  const approval = { approvalKind: 'fileChange' as const, summary, detail, files, ...(isDelete(t) ? { canSession: false } : {}) }
  return { ...base, toolName: 'agy:fileChange', input: { file_path: arg(t, 'path'), paths: [first, ...rest, ...(dest ? [shownPath(dest, root)] : [])] }, ...(isDelete(t) ? { danger: 'deletes-files' as const } : {}), approval }
}

function mcpRequest(t: ToolRef, base: CardBase): CardRequest {
  const server = t.serverName
  if (!server) return { ...base, toolName: t.name, input: t.args }
  const params = callValues(t.args)
  return {
    ...base,
    toolName: `mcp__${server}__${t.name}`,
    input: { server, tool: t.name, args: t.args },
    approval: { approvalKind: 'mcpTool', summary: clip(`${server} · ${t.name}`), detail: `${server} · ${t.name}`, mcp: { server, tool: t.name, params } }
  }
}
