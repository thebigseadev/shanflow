// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClaudeMd } from './cost'
import type { Project } from './domain'

export interface PermissionRuleInfo {
  toolName: string
  decision: 'allow' | 'deny'
  savedFrom?: string
  savedAt?: number
}

export type ConfigOrigin = 'project' | 'local' | 'user' | 'plugin' | 'managed'

export type ConfigScope = 'app' | 'project'

export type ScaffoldKind = 'command' | 'agent' | 'hook'

export interface ConfigHook {
  event: string
  matcher: string
  command: string
  origin: ConfigOrigin
  file: string
  plugin?: string
  off?: true
  untrusted?: true
}

export interface ConfigEntry {
  name: string
  description: string
  origin: ConfigOrigin
  file: string
  plugin?: string
}

export interface HooksAndCommands {
  hooks: ConfigHook[]
  commands: ConfigEntry[]
  agents: ConfigEntry[]
}

export interface MemoryFileInfo {
  label: string
  path: string
  exists: boolean
  bytes: number
  modifiedAt: number
}

export interface MemoryInfo {
  project: MemoryFileInfo
  global: MemoryFileInfo
  codexProject: MemoryFileInfo
  codexGlobal: MemoryFileInfo
  agyProject?: MemoryFileInfo
}

export type InstructionFileKey = keyof MemoryInfo

export interface ProjectVcs {
  git: boolean
  branch: string | null
  origin: string | null
  originUrl: string | null
}

export interface FolderTrustAsk {
  id: string
  roots: string[]
  older?: true
}

export interface ProjectApi {
  listProjects(): Promise<Project[]>
  addProject(paths?: string[]): Promise<{ projects: Project[]; ask?: FolderTrustAsk }>
  askProjectTrust(projectId: string): Promise<FolderTrustAsk | null>
  answerFolderTrust(askId: string, trust: boolean): Promise<Project[]>
  ensurePlayground(): Promise<Project>
  isFolderEmpty(path: string): Promise<boolean>
  renameProject(projectId: string, name: string): Promise<void>
  removeProject(projectId: string): Promise<void>
}

export type SandboxMode = 'disabled' | 'regular' | 'auto-allow'

export interface SandboxState {
  mode: SandboxMode
  fallback: boolean
  excluded: string[]
  locked: boolean
}

export interface SandboxEdit {
  mode?: SandboxMode
  fallback?: boolean
  exclude?: string
}

export interface ProjectConfigApi {
  getClaudeMd(projectId: string): Promise<ClaudeMd>
  saveClaudeMd(projectId: string, content: string): Promise<void>
  getMemoryInfo(projectId: string): Promise<MemoryInfo>
  listPermissionRules(projectId: string): Promise<PermissionRuleInfo[]>
  removePermissionRule(projectId: string, toolName: string): Promise<PermissionRuleInfo[]>
  hooksAndCommands(projectId: string, engine: 'claude' | 'codex', scope: ConfigScope): Promise<HooksAndCommands>
  scaffoldConfigEntry(projectId: string, kind: ScaffoldKind, scope: ConfigScope): Promise<string>
  removeConfigEntry(projectId: string, path: string): Promise<void>
  openConfigFile(projectId: string, path: string): Promise<void>
  createInstructionFile(projectId: string, file: InstructionFileKey): Promise<string>
  openCodexConfig(): Promise<void>
  getProjectVcs(projectId: string): Promise<ProjectVcs>
  getSandboxSettings(projectId: string): Promise<SandboxState>
  setSandboxSettings(projectId: string, edit: SandboxEdit): Promise<SandboxState>
}
