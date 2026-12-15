// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from './domain'
import type { ModelId } from './models'

export type MicPermissionStatus = 'granted' | 'denied' | 'restricted' | 'not-determined' | 'unknown'

export type SpeechCloudProvider = 'openai' | 'gemini'

export interface SpeechTranscribeRequest {
  audio: Uint8Array
  mimeType: string
  language?: string
  engine: AgentEngine
  model?: ModelId
}

export type SpeechErrorCode =
  | 'missing-key'
  | 'empty-audio'
  | 'unsupported-host'
  | 'network'
  | 'provider-error'

export type SpeechTranscribeResponse =
  | {
      readonly ok: true
      readonly text: string
      readonly provider: SpeechCloudProvider
      readonly detectedLanguage?: string
    }
  | {
      readonly ok: false
      readonly code: SpeechErrorCode
      readonly message: string
      readonly provider?: SpeechCloudProvider
    }

export interface SpeechApi {
  getMicPermission(): Promise<MicPermissionStatus>
  requestMicPermission(): Promise<MicPermissionStatus>
  openMicPermissionSettings(): Promise<void>
  transcribeAudio(req: SpeechTranscribeRequest): Promise<SpeechTranscribeResponse>
}
