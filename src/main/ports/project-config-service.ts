// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  InstructionFileKey,
  McpConfigScope,
  McpServerConfig,
  McpServerFull,
  McpServerInfo,
  MemoryInfo,
  ProjectVcs,
  ScaffoldKind,
  SandboxEdit,
  SandboxState,
  SkillUse
} from '@shared/protocol'

export interface SandboxSources {
  effective: { enabled?: boolean; autoAllowBashIfSandboxed?: boolean; allowUnsandboxedCommands?: boolean; excludedCommands?: string[] } | undefined
  pinned: boolean
}

export interface ProjectConfigService {
  getClaudeMd(projectPath: string): { path: string; content: string; exists: boolean }
  saveClaudeMd(projectPath: string, content: string): void
  listMcpServers(projectPath: string): McpServerInfo[]
  readMcpOverrides(projectPath: string): string[]
  readEngineDisabledMcp(projectPath: string): string[]
  listMcpServerConfigs(projectPath: string): McpServerFull[]
  userMcpServers(): Record<string, McpServerConfig>
  readSkillUsage(): Record<string, SkillUse>
  saveMcpServer(projectPath: string, scope: McpConfigScope, name: string, config: McpServerConfig): Promise<void>
  removeMcpServer(projectPath: string, scope: McpConfigScope, name: string): Promise<void>
  scaffoldConfigEntry(root: string, kind: ScaffoldKind): string
  getMemoryInfo(projectPath: string): MemoryInfo
  createInstructionFile(projectPath: string, key: InstructionFileKey): string
  getProjectVcs(projectPath: string): Promise<ProjectVcs>
  getSandbox(projectPath: string): Promise<SandboxState>
  editSandbox(projectPath: string, edit: SandboxEdit): Promise<SandboxState>
}
