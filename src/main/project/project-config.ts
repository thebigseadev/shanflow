// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { dirname, join, relative, sep } from 'path'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs'
import type {
  ConfigEntry,
  ConfigHook,
  ConfigOrigin,
  HooksAndCommands,
  InstructionFileKey,
  McpConfigScope,
  McpServerConfig,
  McpServerFull,
  McpServerInfo,
  MemoryFileInfo,
  MemoryInfo,
  ProjectVcs,
  ScaffoldKind,
  SkillUse
} from '@shared/protocol'
import { hookRows } from '@shared/config-hooks'
import { isGitRepo, gitBranch } from '../changes/git-exec'
import { atomicWriteSync } from '../platform/atomic-write'
import { logger } from '../platform/logger'
import { leadsAway } from '../platform/other-computer'
import { runGit } from '../vcs/git-run'

const pclog = logger('project-config')

const userConfigFile = (): string => join(process.env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json')

export function getClaudeMd(projectPath: string): { path: string; content: string; exists: boolean } {
  const path = join(projectPath, 'CLAUDE.md')
  const exists = existsSync(path)
  let content = ''
  if (exists) {
    try {
      content = readFileSync(path, 'utf8')
    } catch {
    }
  }
  return { path, content, exists }
}

export function saveClaudeMd(projectPath: string, content: string): void {
  atomicWriteSync(join(projectPath, 'CLAUDE.md'), content)
}

interface RawMcpEntry {
  type?: string
  command?: string
  url?: string
  args?: string[]
  env?: Record<string, string>
  headers?: Record<string, string>
  description?: string
}

type RawMcpServers = Record<string, RawMcpEntry>

interface ClaudeJson {
  mcpServers?: RawMcpServers
  projects?: Record<string, { mcpServers?: RawMcpServers; disabledMcpServers?: unknown }>
}

function readJson<T>(file: string): T | undefined {
  if (!existsSync(file)) return undefined
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch (e) {
    pclog.warn(`failed to parse ${file}: ${e instanceof Error ? e.message : e}`)
    return undefined
  }
}

interface ScopedServers {
  scope: McpConfigScope
  servers: RawMcpServers
  declaredIn?: Record<string, string>
}

export function claudeProjectKey(projectPath: string): string {
  let root = projectPath
  for (let dir = projectPath; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) {
      root = dir
      break
    }
    if (dirname(dir) === dir) break
  }
  const key = root.normalize('NFC')
  return process.platform === 'win32' ? key.split('\\').join('/') : key
}

const projectMcpServers = (dir: string): RawMcpServers =>
  readJson<{ mcpServers?: RawMcpServers }>(join(dir, '.mcp.json'))?.mcpServers ?? {}

function projectMcpServersUpward(projectPath: string): ScopedServers {
  const servers: RawMcpServers = {}
  const declaredIn: Record<string, string> = {}
  for (let dir = projectPath; ; dir = dirname(dir)) {
    for (const [name, entry] of Object.entries(projectMcpServers(dir))) {
      if (name in servers) continue
      servers[name] = entry
      if (dir !== projectPath) declaredIn[name] = relative(projectPath, join(dir, '.mcp.json')).split(sep).join('/')
    }
    if (dirname(dir) === dir) break
  }
  return { scope: 'project', servers, declaredIn }
}

function scopedServers(projectPath: string, userFile: string): { all: ScopedServers[]; off: Set<string> } {
  const claude = readJson<ClaudeJson>(userFile)
  const local = claude?.projects?.[claudeProjectKey(projectPath)]
  const off = local?.disabledMcpServers
  return {
    all: [
      { scope: 'user', servers: claude?.mcpServers ?? {} },
      { scope: 'local', servers: local?.mcpServers ?? {} },
      projectMcpServersUpward(projectPath)
    ],
    off: new Set(Array.isArray(off) ? off.filter((n): n is string => typeof n === 'string') : [])
  }
}

function toConfig(cfg: RawMcpEntry): McpServerConfig {
  if (cfg?.url && cfg?.type !== 'stdio') {
    return {
      type: cfg.type === 'sse' ? 'sse' : 'http',
      url: cfg.url,
      ...(cfg.headers ? { headers: cfg.headers } : {}),
      ...(cfg.description ? { description: cfg.description } : {})
    }
  }
  return {
    type: 'stdio',
    command: cfg?.command ?? '',
    ...(cfg?.args ? { args: cfg.args } : {}),
    ...(cfg?.env ? { env: cfg.env } : {}),
    ...(cfg?.description ? { description: cfg.description } : {})
  }
}

export function readSkillUsage(file: string = userConfigFile()): Record<string, SkillUse> {
  return readJson<{ skillUsage?: Record<string, SkillUse> }>(file)?.skillUsage ?? {}
}

export function readMcpOverrides(projectPath: string): string[] {
  const file = join(projectPath, '.mcp-overrides.json')
  if (leadsAway(file) || !existsSync(file)) return []
  try {
    const json = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(json.disabled) ? json.disabled : []
  } catch (e) {
    pclog.warn(`failed to parse ${file}: ${e instanceof Error ? e.message : e}`)
    return []
  }
}

export function readEngineDisabledMcp(projectPath: string, file: string = userConfigFile()): string[] {
  return [...scopedServers(projectPath, file).off]
}

export function listMcpServers(projectPath: string, userFile: string = userConfigFile()): McpServerInfo[] {
  const { all, off } = scopedServers(projectPath, userFile)
  return all.flatMap(({ scope, servers }) =>
    Object.entries(servers).map(([name, cfg]) => ({
      name,
      scope,
      type: cfg?.type ?? (cfg?.command ? 'stdio' : cfg?.url ? 'http' : 'unknown'),
      ...(cfg?.description ? { description: cfg.description } : {}),
      projectDisabled: off.has(name)
    }))
  )
}

export function listMcpServerConfigs(projectPath: string, userFile: string = userConfigFile()): McpServerFull[] {
  const { all, off } = scopedServers(projectPath, userFile)
  return all.flatMap(({ scope, servers, declaredIn }) =>
    Object.entries(servers).map(([name, cfg]) => ({
      name,
      scope,
      projectDisabled: off.has(name),
      config: toConfig(cfg),
      ...(declaredIn?.[name] ? { declaredIn: declaredIn[name] } : {})
    }))
  )
}

export function userMcpServers(file: string = userConfigFile()): Record<string, McpServerConfig> {
  const out: Record<string, McpServerConfig> = {}
  for (const [name, cfg] of Object.entries(readJson<ClaudeJson>(file)?.mcpServers ?? {})) {
    const config = toConfig(cfg)
    delete config.description
    out[name] = config
  }
  return out
}

export function storedMcpEntry(
  projectPath: string,
  scope: Exclude<McpConfigScope, 'project'>,
  name: string,
  userFile: string = userConfigFile()
): unknown {
  const claude = readJson<ClaudeJson>(userFile)
  return (scope === 'user' ? claude?.mcpServers : claude?.projects?.[claudeProjectKey(projectPath)]?.mcpServers)?.[name]
}

function readMcpFile(file: string): { mcpServers: Record<string, unknown>; [k: string]: unknown } {
  if (!existsSync(file)) return { mcpServers: {} }
  const json = JSON.parse(readFileSync(file, 'utf8'))
  if (!json.mcpServers || typeof json.mcpServers !== 'object') json.mcpServers = {}
  return json
}

const FORM_KEYS = new Set(['type', 'command', 'args', 'env', 'url', 'headers', 'description'])

function formEntry(config: McpServerConfig): Record<string, unknown> {
  if (config.type === 'stdio') {
    const e: Record<string, unknown> = { type: 'stdio', command: config.command }
    if (config.args?.length) e.args = config.args
    if (config.env && Object.keys(config.env).length) e.env = config.env
    if (config.description) e.description = config.description
    return e
  }
  const e: Record<string, unknown> = { type: config.type, url: config.url }
  if (config.headers && Object.keys(config.headers).length) e.headers = config.headers
  if (config.description) e.description = config.description
  return e
}

export function mcpFileEntry(config: McpServerConfig, previous?: unknown): Record<string, unknown> {
  const kept = previous && typeof previous === 'object' ? Object.entries(previous).filter(([k]) => !FORM_KEYS.has(k)) : []
  return { ...formEntry(config), ...Object.fromEntries(kept) }
}

export function saveProjectMcpServer(projectPath: string, name: string, config: McpServerConfig): void {
  const file = join(projectPath, '.mcp.json')
  const json = readMcpFile(file)
  json.mcpServers[name] = mcpFileEntry(config, json.mcpServers[name])
  atomicWriteSync(file, JSON.stringify(json, null, 2))
}

export function removeProjectMcpServer(projectPath: string, name: string): void {
  const file = join(projectPath, '.mcp.json')
  if (!existsSync(file)) return
  const json = readMcpFile(file)
  delete json.mcpServers[name]
  atomicWriteSync(file, JSON.stringify(json, null, 2))
}

function readHooks(file: string, origin: ConfigOrigin): ConfigHook[] {
  if (!existsSync(file)) return []
  try {
    return hookRows(JSON.parse(readFileSync(file, 'utf8')), origin, file)
  } catch (e) {
    pclog.warn(`failed to parse ${file}: ${e instanceof Error ? e.message : e}`)
    return []
  }
}

function parseFrontmatter(content: string): Record<string, string> {
  if (!content.startsWith('---')) return {}
  const end = content.indexOf('\n---', 3)
  if (end < 0) return {}
  const out: Record<string, string> = {}
  for (const line of content.slice(3, end).split('\n')) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    const key = m?.[1]
    const val = m?.[2]
    if (key !== undefined && val !== undefined) out[key] = val.trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return out
}

function walkMdFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkMdFiles(path))
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(path)
  }
  return out
}

const CONFIG_DIRS = { command: 'commands', agent: 'agents' } as const

export function configEntries(claudeDir: string, kind: 'command' | 'agent', origin: ConfigOrigin, plugin?: string): ConfigEntry[] {
  const dir = join(claudeDir, CONFIG_DIRS[kind])
  const entries: ConfigEntry[] = []
  for (const path of walkMdFiles(dir)) {
    const segments = relative(dir, path).slice(0, -'.md'.length).split(sep)
    let front: Record<string, string> = {}
    try {
      front = parseFrontmatter(readFileSync(path, 'utf8'))
    } catch {
    }
    const name = kind === 'command' ? `/${segments.join(':')}` : (front.name || segments.at(-1)!)
    entries.push({ name, description: front.description ?? '', origin, file: path, ...(plugin ? { plugin } : {}) })
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name))
}

export function claudeHooksAndCommands(projectPath: string | null, home: string = homedir()): HooksAndCommands {
  const user = join(home, '.claude')
  const repo = projectPath ? join(projectPath, '.claude') : null
  const both = (kind: 'command' | 'agent'): ConfigEntry[] => [
    ...(repo ? configEntries(repo, kind, 'project') : []),
    ...configEntries(user, kind, 'user')
  ]
  return {
    hooks: [
      ...(repo ? [...readHooks(join(repo, 'settings.json'), 'project'), ...readHooks(join(repo, 'settings.local.json'), 'local')] : []),
      ...readHooks(join(user, 'settings.json'), 'user')
    ],
    commands: both('command'),
    agents: both('agent')
  }
}

const SCAFFOLD_TEMPLATES = {
  command: `---
description: Describe what this command does
---

Prompt sent when the command runs. $ARGUMENTS carries anything typed after it.
`,
  agent: `---
name: NAME
description: Describe when this agent should be used
---

System prompt for the agent — its role, what it must do, and what it returns.
`
} as const

function settingsFile(root: string): string {
  const file = join(root, '.claude', 'settings.json')
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    atomicWriteSync(file, '{}\n')
  }
  return file
}

export function scaffoldConfigEntry(root: string, kind: ScaffoldKind): string {
  if (kind === 'hook') return settingsFile(root)
  const dir = join(root, '.claude', CONFIG_DIRS[kind])
  mkdirSync(dir, { recursive: true })
  const base = kind === 'command' ? 'new-command' : 'new-agent'
  let name = base
  for (let n = 2; existsSync(join(dir, `${name}.md`)); n++) name = `${base}-${n}`
  const path = join(dir, `${name}.md`)
  atomicWriteSync(path, SCAFFOLD_TEMPLATES[kind].replace('NAME', name))
  return path
}

function memoryFile(label: string, path: string): MemoryFileInfo {
  try {
    const stat = statSync(path)
    return { label, path, exists: true, bytes: stat.size, modifiedAt: Math.round(stat.mtimeMs) }
  } catch {
    return { label, path, exists: false, bytes: 0, modifiedAt: 0 }
  }
}

function instructionPaths(projectPath: string): Record<InstructionFileKey, { label: string; path: string }> {
  return {
    project: { label: 'CLAUDE.md', path: join(projectPath, 'CLAUDE.md') },
    global: { label: '~/.claude/CLAUDE.md', path: join(homedir(), '.claude', 'CLAUDE.md') },
    codexProject: { label: 'AGENTS.md', path: join(projectPath, 'AGENTS.md') },
    codexGlobal: { label: '~/.codex/AGENTS.md', path: join(homedir(), '.codex', 'AGENTS.md') },
    agyProject: { label: 'GEMINI.md', path: join(projectPath, 'GEMINI.md') }
  }
}

export function getMemoryInfo(projectPath: string): MemoryInfo {
  const paths = instructionPaths(projectPath)
  const info = (key: InstructionFileKey): MemoryFileInfo => memoryFile(paths[key].label, paths[key].path)
  return {
    project: info('project'),
    global: info('global'),
    codexProject: info('codexProject'),
    codexGlobal: info('codexGlobal'),
    agyProject: info('agyProject')
  }
}

export function createInstructionFile(projectPath: string, key: InstructionFileKey): string {
  const { path } = instructionPaths(projectPath)[key]
  mkdirSync(dirname(path), { recursive: true })
  try {
    writeFileSync(path, '', { flag: 'wx' })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
  }
  return path
}

async function originUrl(projectPath: string): Promise<string | null> {
  try {
    return (await runGit(projectPath, ['remote', 'get-url', 'origin'])).trim() || null
  } catch {
    return null
  }
}

function displayOrigin(url: string): string {
  const bare = url.trim().replace(/\.git$/, '')
  const scp = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(bare)
  if (scp && !bare.includes('://')) return `${scp[1]}/${scp[2]}`
  return bare.replace(/^[a-z+]+:\/\//i, '').replace(/^[^@/]+@/, '')
}

export async function getProjectVcs(projectPath: string): Promise<ProjectVcs> {
  if (!(await isGitRepo(projectPath))) return { git: false, branch: null, origin: null, originUrl: null }
  const [branch, origin] = await Promise.all([gitBranch(projectPath), originUrl(projectPath)])
  return { git: true, branch, origin: origin ? displayOrigin(origin) : null, originUrl: origin }
}
