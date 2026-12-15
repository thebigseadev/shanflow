// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { shell, systemPreferences } from 'electron'
import type { MicPermissionStatus } from '@shared/protocol'
import { logger } from '../platform/logger'

const log = logger('speech/mic')

const MAC_MIC_PANE = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
const WIN_MIC_PANE = 'ms-settings:privacy-microphone'

function normalizeStatus(raw: string): MicPermissionStatus {
  if (raw === 'granted' || raw === 'denied' || raw === 'restricted' || raw === 'not-determined') {
    return raw
  }
  return 'unknown'
}

export function getMicPermissionStatus(): MicPermissionStatus {
  if (process.platform === 'darwin' || process.platform === 'win32') {
    try {
      return normalizeStatus(systemPreferences.getMediaAccessStatus('microphone'))
    } catch (err) {
      log.warn(`getMediaAccessStatus(microphone) failed: ${err instanceof Error ? err.message : String(err)}`)
      return 'unknown'
    }
  }
  return 'granted'
}

export async function requestMicPermission(): Promise<MicPermissionStatus> {
  if (process.platform === 'darwin') {
    const current = getMicPermissionStatus()
    if (current === 'granted' || current === 'denied' || current === 'restricted') {
      return current
    }
    try {
      const granted = await systemPreferences.askForMediaAccess('microphone')
      return granted ? 'granted' : 'denied'
    } catch (err) {
      log.warn(`askForMediaAccess(microphone) failed: ${err instanceof Error ? err.message : String(err)}`)
      return getMicPermissionStatus()
    }
  }
  return getMicPermissionStatus()
}

export async function openMicPermissionSettings(): Promise<void> {
  if (process.platform === 'darwin') {
    // Prompt TCC first so macOS registers this app in Privacy & Security -> Microphone.
    try {
      await systemPreferences.askForMediaAccess('microphone')
    } catch (err) {
      log.warn(`askForMediaAccess(microphone) before opening settings failed: ${err instanceof Error ? err.message : String(err)}`)
    }
    await shell.openExternal(MAC_MIC_PANE)
  } else if (process.platform === 'win32') {
    await shell.openExternal(WIN_MIC_PANE)
  }
}
