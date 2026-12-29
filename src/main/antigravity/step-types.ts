// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface Usage {
  prompt: number
  cached: number
  candidates: number
  thoughts: number
  total: number
}

export type McpServerSpec =
  | { name: string; url: string; headers: Record<string, string> }
  | { name: string; command: string; args: string[]; env: Record<string, string>; relay: boolean }

export interface ToolRef {
  name: string
  serverName?: string | undefined
  args: Record<string, unknown>
  also?: readonly ToolRef[] | undefined
}

export interface StepFinal {
  id: string
  trajectoryId: string
  parentTrajectoryId: string
  index: number
  type: 'TEXT_RESPONSE' | 'TOOL_CALL' | 'SYSTEM_MESSAGE' | 'COMPACTION' | 'FINISH' | 'THINKING' | 'UNKNOWN'
  source: 'USER' | 'MODEL' | 'SYSTEM' | 'UNKNOWN'
  target: 'TARGET_USER' | 'TARGET_ENVIRONMENT' | 'TARGET_UNSPECIFIED' | 'UNKNOWN'
  status: 'ACTIVE' | 'DONE' | 'WAITING_FOR_USER' | 'ERROR' | 'CANCELED' | 'UNKNOWN'
  text?: string | undefined
  thinking?: string | undefined
  tool?: ToolRef | undefined
  error?: string | undefined
  usage?: Usage | undefined
  hookStepId?: string | undefined
}

export interface StepUpdate extends StepFinal {
  textDelta?: string | undefined
  thinkingDelta?: string | undefined
}

export interface ToolDecideParams {
  sessionId: string
  turnId: string
  stepId: string
  tool: ToolRef
}

export interface ToolDecideResult {
  allow: boolean
  message?: string | undefined
}
