// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { resolveSettings, type Settings } from '@anthropic-ai/claude-agent-sdk'
import { atomicWriteSync, loadJsonFileSync } from '../platform/atomic-write'
import { checkoutRoots, realpathOr } from '../platform/checkout-roots'
import { leadsAway, onOtherComputer } from '../platform/other-computer'
import { folderTrusted } from './folder-trust'
import { isLocalSettingsTracked } from './local-settings-tracked'
import { skillCommandsIn } from './project-skill-commands'

export interface OwnedSettings {
  own: Settings[]
  project: Settings[]
}

export interface HeldSettings {
  kept: Settings
  untrusted: Settings[]
  unapproved: Settings[]
}

type Shipped = Record<string, string[]>

export const HELPERS = ['apiKeyHelper', 'proxyAuthHelper', 'awsCredentialExport', 'awsAuthRefresh', 'gcpAuthRefresh', 'otelHeadersHelper'] as const

export const setsEnvOrHelper = (s: Settings): boolean => Object.keys(s.env ?? {}).length > 0 || HELPERS.some((h) => s[h])

const UNREAD = 'unread'
const EMPTY_FILE = /^\uFEFF?\s*(\{\s*\})?\s*$/

let recordFile: string | undefined

export function keepShippedSettingsAt(path: string): void {
  recordFile = path
}

function load(): Shipped {
  const loaded = recordFile ? loadJsonFileSync<Shipped>(recordFile) : undefined
  return loaded?.present ? loaded.value : {}
}

function save(shipped: Shipped): void {
  if (recordFile) atomicWriteSync(recordFile, JSON.stringify(shipped))
}

const print = (part: Settings): string => createHash('sha256').update(JSON.stringify(part)).digest('hex')

const server = (name: string): Settings => ({ enabledMcpjsonServers: [name] })

function partsOf(settings: Settings): Settings[] {
  const { env = {}, enabledMcpjsonServers = [], permissions: { allow = [], ...permissions } = {}, ...rest } = settings
  return [
    ...Object.entries(env).map(([name, value]) => ({ env: { [name]: value } })),
    ...enabledMcpjsonServers.map(server),
    ...allow.map((rule) => ({ permissions: { allow: [rule] } })),
    ...Object.entries(permissions).map(([key, value]) => ({ permissions: { [key]: value } })),
    ...Object.entries(rest).map(([key, value]) => ({ [key]: value }))
  ]
}

function textOf(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

async function printsIn(dir: string): Promise<string[]> {
  const { sources } = await resolveSettings({ cwd: dir, settingSources: ['local'] })
  const local = sources.filter((s) => s.source === 'local')
  if (local.length) return local.flatMap((s) => partsOf(s.settings).map(print))
  const file = join(dir, '.claude', 'settings.local.json')
  return !leadsAway(file) && EMPTY_FILE.test(textOf(file) ?? '') ? [] : [UNREAD]
}

function linkedWorktrees(root: string): string[] {
  const records = join(root, '.git', 'worktrees')
  if (leadsAway(records)) return []
  try {
    return readdirSync(records).flatMap((name) => {
      const file = join(records, name, 'gitdir')
      const link = leadsAway(file) ? undefined : textOf(file)?.trim()
      return link && !onOtherComputer(link, records) ? [dirname(resolve(records, name, link))] : []
    })
  } catch {
    return []
  }
}

async function noteAs(key: string, dirs: string[]): Promise<void> {
  const prints = (await Promise.all([...new Set(dirs)].map(printsIn))).flat()
  save({ ...load(), [key]: [...new Set(prints)] })
}

export async function noteShippedSettings(projectPath: string, listed: string[]): Promise<void> {
  const dir = realpathOr(projectPath)
  const roots = checkoutRoots(dir)
  if (!listed.some((path) => checkoutRoots(path)[0] === roots[0])) return noteAs(roots[0], [dir, roots[0], ...linkedWorktrees(roots[0])])
  if (![...roots, ...listed.map(realpathOr)].includes(dir)) await noteAs(dir, [dir])
}

function recordKeys(path: string): string[] {
  const keys: string[] = [...checkoutRoots(path)]
  for (let dir = realpathOr(path); !keys.includes(dir); dir = dirname(dir)) keys.push(dir)
  return keys
}

function shippedWith(dir: string): Set<string> {
  const shipped = load()
  return new Set(recordKeys(dir).flatMap((key) => shipped[key] ?? []))
}

export function acceptShippedServer(projectPath: string, name: string): void {
  const shipped = load()
  for (const key of recordKeys(projectPath)) if (shipped[key]) shipped[key] = shipped[key].filter((p) => p !== print(server(name)))
  save(shipped)
}

function parentsOf(dir: string): string[] {
  const parent = dirname(dir)
  return parent === dir ? [] : [parent, ...parentsOf(parent)]
}

function anyTrusted(folders: string[]): boolean {
  try {
    const file = join(process.env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json')
    const { projects } = JSON.parse(readFileSync(file, 'utf8')) as { projects: Record<string, { hasTrustDialogAccepted?: boolean }> }
    return folders.some((path) => projects[path.normalize('NFC').split('\\').join('/')]?.hasTrustDialogAccepted === true)
  } catch {
    return false
  }
}

export const trustedInClaudeCode = (dir: string): boolean => anyTrusted([checkoutRoots(dir)[0]])

function cutShipped(dir: string, settings: Settings): OwnedSettings {
  const shipped = shippedWith(dir)
  const parts = partsOf(settings)
  const theirs = (part: Settings): boolean => shipped.has(UNREAD) || shipped.has(print(part))
  const project = parts.filter(theirs)
  if (!project.length || trustedInClaudeCode(dir)) return { own: [settings], project: [] }
  return { own: parts.filter((part) => !theirs(part)), project }
}

export async function ownedParts(dir: string, file: string, settings: Settings): Promise<OwnedSettings> {
  if (await isLocalSettingsTracked(dir, file)) return { own: [], project: [settings] }
  return cutShipped(dir, settings)
}

function joined(parts: Settings[]): Settings {
  const lists = (key: 'allow' | 'deny' | 'ask'): string[] => parts.flatMap((p) => p.permissions?.[key] ?? [])
  return {
    ...Object.assign({}, ...parts),
    enabledMcpjsonServers: parts.flatMap((p) => p.enabledMcpjsonServers ?? []),
    permissions: { ...Object.assign({}, ...parts.map((p) => p.permissions)), allow: lists('allow'), deny: lists('deny'), ask: lists('ask') }
  }
}

const isApproval = (part: Settings): boolean => 'enabledMcpjsonServers' in part || 'enableAllProjectMcpServers' in part

const hasRecord = (cwd: string): boolean => {
  const shipped = load()
  return recordKeys(cwd).some((key) => shipped[key])
}

async function sharedParts(cwd: string, root: string): Promise<Settings[]> {
  const dirs = [...new Set([realpathOr(cwd), root])]
  const [{ sources }, skills] = await Promise.all([resolveSettings({ cwd, settingSources: ['project'] }), skillCommandsIn(dirs)])
  const { hooks, sandbox } = sources.find((s) => s.source === 'project')?.settings ?? {}
  return [
    ...(hooks || skills.hooks ? [{ hooks: hooks ?? {} }] : []),
    ...(sandbox ? [{ sandbox }] : []),
    ...(skills.shellLines ? [{ skillShellLines: true }] : [])
  ]
}

export async function settingsUntilTrusted(cwd: string): Promise<HeldSettings | undefined> {
  if (!hasRecord(cwd) || folderTrusted(cwd) || trustedInClaudeCode(cwd)) return undefined
  const root = checkoutRoots(cwd)[0]
  const noGit = !existsSync(join(root, '.git'))
  const byTrust = !noGit || !anyTrusted(parentsOf(root))
  const kept: Settings[] = []
  const untrusted: Settings[] = []
  const unapproved: Settings[] = []
  for (const dir of new Set([root, realpathOr(cwd)])) {
    const { sources } = await resolveSettings({ cwd: dir, settingSources: ['local'] })
    for (const { path, settings } of sources.filter((s) => s.source === 'local')) {
      const shipped = cutShipped(dir, settings).project
      const { own, project } = await ownedParts(dir, path!, settings)
      const back = (part: Settings): boolean => byTrust && !(noGit && isApproval(part))
      if (noGit || project[0] !== settings) untrusted.push(...shipped.filter(back))
      unapproved.push(...shipped.filter((part) => noGit && !back(part)))
      const users = noGit ? cutShipped(dir, settings).own : own
      kept.push(...users.flatMap(partsOf).filter((part) => !setsEnvOrHelper(part)))
    }
  }
  ;(byTrust ? untrusted : unapproved).push(...(await sharedParts(cwd, root)))
  return { kept: joined(kept), untrusted, unapproved }
}
