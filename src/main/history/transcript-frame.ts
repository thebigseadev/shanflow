// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface FrameUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number }
}

export interface FrameContentBlock {
  type?: string
  text?: string
  thinking?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
  tool_use_id?: string
  content?: unknown
  is_error?: boolean
  source?: { type?: string; media_type?: string; data?: string }
}

export interface FrameMessage {
  id?: unknown
  model?: unknown
  content?: string | FrameContentBlock[]
  usage?: FrameUsage
}

export interface TranscriptFrame {
  type?: string
  subtype?: string
  timestamp?: unknown
  isCompactSummary?: unknown
  compactMetadata?: { trigger?: unknown; preTokens?: unknown; postTokens?: unknown }
  isMeta?: unknown
  isSidechain?: unknown
  uuid?: unknown
  parentUuid?: unknown
  logicalParentUuid?: unknown
  interruptedMessageId?: unknown
  parent_tool_use_id?: unknown
  toolUseResult?: unknown
  _capturedAt?: unknown
  aiTitle?: unknown
  customTitle?: unknown
  forkedFrom?: { messageUuid?: unknown }
  sessionId?: unknown
  sessions?: unknown
  isApiErrorMessage?: unknown
  error?: unknown
  message?: FrameMessage
  origin?: FrameOrigin
  attachment?: { type?: string; prompt?: FrameContentBlock[] | string; source_uuid?: string; origin?: FrameOrigin }
}

export interface FrameOrigin {
  kind?: unknown
  name?: unknown
  body?: unknown
  senderTaskId?: unknown
}
