// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HandlerContext, HandlersFor } from '../handler-context'
import { resolveLoginShellEnv } from '../../boot/shell-env'
import {
  getMicPermissionStatus,
  openMicPermissionSettings,
  requestMicPermission
} from '../../speech/mic-permission'
import { createSpeechService } from '../../speech/speech-service'

export function speechHandlers(
  ctx: HandlerContext
): HandlersFor<'getMicPermission' | 'requestMicPermission' | 'openMicPermissionSettings' | 'transcribeAudio'> {
  const speech = createSpeechService({
    getSettings: () => ctx.settingsStore.getSettings(),
    getProviderKey: (p) => ctx.providers.getKey(p),
    resolveEnv: resolveLoginShellEnv
  })
  return {
    getMicPermission: () => getMicPermissionStatus(),
    requestMicPermission: () => requestMicPermission(),
    openMicPermissionSettings: () => openMicPermissionSettings(),
    transcribeAudio: (req) => speech.transcribe(req)
  }
}
