// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ModelId, PermissionDecision, RemoteSyncLink } from '@shared/protocol'

export type BridgeCloseReason =
  | 'jwt-expired'
  | 'superseded'
  | 'creds-untrusted'
  | 'creds-stale-login'
  | 'creds-invalid'
  | 'not-entitled'
  | 'no-token'
  | 'network'

export interface BridgeClose {
  readonly reason: BridgeCloseReason
  readonly reconnect: boolean
}

export type BridgeAttachResult =
  | {
      readonly ok: true
      readonly cseId: string
      readonly url: string
      readonly sequenceNum: number
      readonly epoch: number
      readonly expiresInSec: number
    }
  | { readonly ok: false; readonly reason: BridgeCloseReason }

export interface BridgeGitContext {
  readonly gitRepoUrl: string
  readonly branch: string
  readonly defaultBranch?: string
}

export interface BridgeAttachParams {
  readonly sessionId: string
  readonly title: string
  readonly cwd: string
  readonly model: ModelId
  readonly gitContext?: BridgeGitContext
  readonly resume?: RemoteSyncLink
}

export interface BridgeMetadata {
  readonly branch?: string
  readonly dir?: string
}

export interface BridgePermissionMirror {
  readonly requestId: string
  readonly toolName: string
  readonly displayToolName: string
  readonly actionDescription: string
  readonly input: Record<string, unknown>
}

export interface BridgeInboundSink {
  onInboundPrompt(sessionId: string, text: string, attachmentLost?: boolean): void
  onUnreadablePrompt(sessionId: string): void
  onPermissionAnswer(sessionId: string, requestId: string, decision: PermissionDecision): void
  onInterrupt(sessionId: string): void
  onSetModel(sessionId: string, model: ModelId): void
  onUnsupportedControl(sessionId: string, control: 'set-max-thinking-tokens'): void
  onClose(sessionId: string, close: BridgeClose): void
}

export interface RemoteBridgePort {
  attach(params: BridgeAttachParams, sink: BridgeInboundSink): Promise<BridgeAttachResult>
  tee(sessionId: string, frame: unknown): void
  mirrorPrompt(sessionId: string, text: string): void
  appNotice(sessionId: string, text: string): void
  replayHistory(sessionId: string, frames: ReadonlyArray<unknown>): void
  guardResume(sessionId: string, frames: ReadonlyArray<unknown>): void
  sendResult(sessionId: string): void
  reportState(sessionId: string, state: 'running' | 'idle' | 'requires_action'): void
  reportMetadata(sessionId: string, meta: BridgeMetadata): void
  mirrorPermission(sessionId: string, req: BridgePermissionMirror): void
  cancelPermission(sessionId: string, requestId: string): void
  reconnect(sessionId: string): Promise<BridgeAttachResult>
  detach(sessionId: string): Promise<{ readonly sequenceNum: number; readonly epoch: number } | undefined>
}
