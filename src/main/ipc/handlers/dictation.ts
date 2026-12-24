// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { shell, systemPreferences } from 'electron'
import type { HandlerContext, HandlersFor } from '../handler-context'

const MIC_SETTINGS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  win32: 'ms-settings:privacy-microphone'
}

async function askMicrophone(): Promise<boolean> {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return true
  const status = systemPreferences.getMediaAccessStatus('microphone')
  if (status === 'granted') return true
  if (process.platform === 'darwin' && status === 'not-determined') return systemPreferences.askForMediaAccess('microphone')
  return status !== 'denied' && status !== 'restricted'
}

export function dictationHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'getDictationModel'
  | 'downloadDictationModel'
  | 'cancelDictationDownload'
  | 'removeDictationModel'
  | 'askMicrophone'
  | 'openMicrophoneSettings'
  | 'startDictation'
  | 'dictationAudio'
  | 'stopDictation'
  | 'cancelDictation'
> {
  const { models, service } = ctx.dictation
  const announce = <T extends ReturnType<typeof models.model>>(model: T): T => {
    ctx.emit({ type: 'dictation.model', model })
    return model
  }
  return {
    getDictationModel: () => models.model(),
    downloadDictationModel: async () => {
      const model = await models.download((m) => ctx.emit({ type: 'dictation.model', model: m }))
      if (model.state === 'ready') await service.load()
      return announce(model)
    },
    cancelDictationDownload: () => models.cancelDownload(),
    removeDictationModel: async () => {
      service.dispose()
      return announce(await models.remove())
    },
    askMicrophone,
    openMicrophoneSettings: async () => {
      const url = MIC_SETTINGS[process.platform]
      if (url) await shell.openExternal(url)
    },
    startDictation: (lang) => service.start(lang),
    dictationAudio: async (samples) => service.audio(samples),
    stopDictation: () => service.stop(),
    cancelDictation: async () => service.cancel()
  }
}
