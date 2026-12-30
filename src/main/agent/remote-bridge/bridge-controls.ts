// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  SDKControlRequest,
  SDKControlResponse,
  SDKMessage
} from '@anthropic-ai/claude-agent-sdk'
import type { AttachBridgeSessionOptions } from '@anthropic-ai/claude-agent-sdk/bridge'
import { randomUUID } from 'crypto'
import { DEFAULT_MODEL, type ModelId, type PermissionDecision } from '@shared/protocol'
import { opensAsSummary, type TranscriptFrame } from '../../transcript'
import type { BridgeClose, BridgeInboundSink, BridgePermissionMirror } from '../../ports'

const CLOSE_VERDICTS: Readonly<Record<number, BridgeClose>> = {
  401: { reason: 'jwt-expired', reconnect: true },
  403: { reason: 'creds-invalid', reconnect: false },
  404: { reason: 'creds-invalid', reconnect: false },
  4090: { reason: 'superseded', reconnect: false },
  4091: { reason: 'network', reconnect: false },
  4092: { reason: 'network', reconnect: false },
  4093: { reason: 'network', reconnect: true },
  4094: { reason: 'jwt-expired', reconnect: true }
}

const UNKNOWN_CLOSE: BridgeClose = { reason: 'network', reconnect: false }

export function classifyClose(code?: number): BridgeClose {
  return (code !== undefined ? CLOSE_VERDICTS[code] : undefined) ?? UNKNOWN_CLOSE
}

const TOKEN_SHAPES = /eyJ[\w-]{6,}\.[\w-]+\.[\w-]+|sk-ant-[A-Za-z0-9_-]{8,}/g

export function scrubTokens(err: unknown): string {
  return String(err).replace(TOKEN_SHAPES, '[redacted]')
}

interface InboundReadShape {
  message?: { content?: string | ReadonlyArray<{ type?: string; text?: string }> }
}

export function inboundText(msg: SDKMessage): string {
  const content = (msg as InboundReadShape).message?.content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text ?? '')
    .join('')
    .trim()
}

interface UnreadableReadShape {
  type?: string
  isReplay?: boolean
  isSynthetic?: boolean
  file_attachments?: ReadonlyArray<unknown>
  message?: { content?: string | ReadonlyArray<{ type?: string }> }
}

export function carriesUnreadable(msg: SDKMessage): boolean {
  const m = msg as UnreadableReadShape
  if (m.type !== 'user' || m.isReplay || m.isSynthetic) return false
  if (m.file_attachments?.length) return true
  const content = m.message?.content
  return Array.isArray(content) && content.some((b) => b.type !== 'text' && b.type !== 'tool_result')
}

interface PermissionAnswerReadShape {
  subtype: 'success' | 'error'
  request_id: string
  response?: { behavior?: unknown }
}

export function permissionAnswer(
  res: SDKControlResponse
): { readonly requestId: string; readonly decision: PermissionDecision } | undefined {
  const inner = res.response as PermissionAnswerReadShape | undefined
  if (!inner?.request_id || inner.subtype !== 'success') return undefined
  const behavior = inner.response?.behavior
  if (behavior !== 'allow' && behavior !== 'deny') return undefined
  return { requestId: inner.request_id, decision: behavior === 'allow' ? 'allow-once' : 'deny' }
}

export function permissionFrame(req: BridgePermissionMirror): SDKControlRequest {
  return {
    type: 'control_request',
    request_id: req.requestId,
    request: {
      subtype: 'can_use_tool',
      tool_name: req.toolName,
      input: req.input,
      display_name: req.displayToolName,
      description: req.actionDescription,
      tool_use_id: req.requestId
    }
  }
}

interface FrameReadShape {
  type?: string
  isReplay?: boolean
  isSynthetic?: boolean
  parent_tool_use_id?: string | null
}

export function mirrorable(frame: unknown): boolean {
  const f = frame as FrameReadShape
  const isOurNote = !f.isSynthetic && opensAsSummary(frame as TranscriptFrame)
  return !f.isReplay && f.type !== 'result' && f.parent_tool_use_id == null && !isOurNote
}

export function userPromptFrame(text: string): SDKMessage {
  return {
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text }] },
    parent_tool_use_id: null,
    uuid: randomUUID(),
    session_id: ''
  } as SDKMessage
}

export function appNoticeFrame(text: string): SDKMessage {
  return {
    type: 'assistant',
    message: {
      id: `msg_${randomUUID()}`,
      type: 'message',
      role: 'assistant',
      model: '<synthetic>',
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 0, output_tokens: 0 }
    },
    parent_tool_use_id: null,
    uuid: randomUUID(),
    session_id: ''
  } as unknown as SDKMessage
}

export function shuttingDownFrame(cseId: string): SDKMessage {
  return {
    type: 'system',
    subtype: 'worker_shutting_down',
    reason: 'host_exit',
    uuid: randomUUID(),
    session_id: cseId
  }
}

export interface BridgeCallbackParams {
  readonly sessionId: string
  readonly sink: BridgeInboundSink
  readonly isSupportedModel?: (model: ModelId) => boolean
  readonly onTerminal?: (sessionId: string) => void
  readonly isReplayedEcho?: (msg: SDKMessage) => boolean
}

type BridgeCallbacks = Pick<
  AttachBridgeSessionOptions,
  | 'onInboundMessage'
  | 'onPermissionResponse'
  | 'onInterrupt'
  | 'onSetModel'
  | 'onSetPermissionMode'
  | 'onSetMaxThinkingTokens'
  | 'onClose'
>

export function bridgeCallbacks(p: BridgeCallbackParams): BridgeCallbacks {
  const { sessionId, sink } = p
  return {
    onInboundMessage: (msg) => {
      if (p.isReplayedEcho?.(msg)) return
      const text = inboundText(msg)
      const unreadable = carriesUnreadable(msg)
      if (text) sink.onInboundPrompt(sessionId, text, unreadable)
      else if (unreadable) sink.onUnreadablePrompt(sessionId)
    },
    onPermissionResponse: (res) => {
      const answer = permissionAnswer(res)
      if (answer) sink.onPermissionAnswer(sessionId, answer.requestId, answer.decision)
    },
    onInterrupt: () => sink.onInterrupt(sessionId),
    onSetModel: (model) => {
      const id = model ?? DEFAULT_MODEL
      if (p.isSupportedModel && !p.isSupportedModel(id)) return { ok: false, error: `unknown model: ${id}` }
      sink.onSetModel(sessionId, id)
      return { ok: true }
    },
    onSetPermissionMode: () => ({ ok: false, error: 'Change the permission mode on the computer.' }),
    onSetMaxThinkingTokens: () => sink.onUnsupportedControl(sessionId, 'set-max-thinking-tokens'),
    onClose: (code) => {
      const close = classifyClose(code)
      if (!close.reconnect) p.onTerminal?.(sessionId)
      sink.onClose(sessionId, close)
    }
  }
}
