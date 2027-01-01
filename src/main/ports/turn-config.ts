// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, McpServerConfig, ModelId, NetworkMode, PermissionMode, ThinkingMode } from '@shared/protocol'

export type SessionMapUse = 'tools' | 'advised'

export interface TurnAppToolFlags {
  chrome?: true | undefined
  chromeExtension?: true | undefined
  nextStepsOff?: true | undefined
  board?: true | undefined
  sessionMap?: SessionMapUse | undefined
}

export interface TurnFolders {
  cwd: string
  trusted?: true | undefined
  forkedFolderNote?: string | undefined
  additionalDirectories?: string[]
  extraDirs?: string[] | undefined
}

export interface TurnConfig extends TurnAppToolFlags, TurnFolders {
  engine: AgentEngine
  model: ModelId
  permissionMode: PermissionMode
  thinking: ThinkingMode
  network?: NetworkMode | undefined
  provider?: string
  disallowedMcpTools: string[]
  rejectedMcpjson?: string[] | undefined
  connectorsOff?: true | undefined
  userMcpServers?: Record<string, McpServerConfig>
  review?: true | undefined
  looksFreely?: true | undefined
  enableWorkflows?: boolean | undefined
  enableFileCheckpointing?: boolean | undefined
  fallbackModel?: ModelId | undefined
  skills?: string[] | undefined
  skillsOff?: string[] | undefined
  outputStyle?: string | undefined
  fastMode?: boolean | undefined
  expectedMcpServers?: string[]
  compactAt?: number | undefined
}
