// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, McpServerConfig, ModelId, NetworkMode, PermissionMode, ThinkingMode } from '@shared/protocol'

export interface TurnAppToolFlags {
  chrome?: true | undefined
  chromeExtension?: true | undefined
  nextStepsOff?: true | undefined
  board?: true | undefined
  sessionMap?: true | undefined
}

export interface TurnConfig extends TurnAppToolFlags {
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
  cwd: string
  review?: true | undefined
  looksFreely?: true | undefined
  forkedFolderNote?: string | undefined
  enableWorkflows?: boolean | undefined
  enableFileCheckpointing?: boolean | undefined
  fallbackModel?: ModelId | undefined
  additionalDirectories?: string[]
  skills?: string[] | undefined
  skillsOff?: string[] | undefined
  outputStyle?: string | undefined
  fastMode?: boolean | undefined
  extraDirs?: string[] | undefined
  expectedMcpServers?: string[]
  compactAt?: number | undefined
}
