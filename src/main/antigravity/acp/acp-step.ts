// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StepFinal, StepUpdate } from '../step-types'
import type { ToolContent, ToolKind, ToolLocation, ToolStatus } from './wire/types'

export interface AcpPayload {
  toolCallId: string
  kind: ToolKind
  title: string
  name?: string | undefined
  rawInput?: unknown
  rawOutput?: unknown
  content: ToolContent[]
  locations: ToolLocation[]
  status: ToolStatus
}

export interface AcpStep extends StepFinal {
  acp?: AcpPayload | undefined
}

export interface AcpStepUpdate extends StepUpdate {
  acp?: AcpPayload | undefined
}
