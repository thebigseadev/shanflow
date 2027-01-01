// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { WORDS } from './words'

const READ_WITHIN_MS = 500

export interface Look {
  theme: 'dark' | 'light'
  textScale: number
  words: (typeof WORDS)['en']
}

export async function ask<T>(question: () => Promise<T>): Promise<T | null> {
  const late = new Promise<null>((done) => setTimeout(done, READ_WITHIN_MS, null))
  try {
    return await Promise.race([question(), late])
  } catch {
    return null
  }
}

export async function readLook(): Promise<Look> {
  const [settings, locale] = await Promise.all([ask(() => window.api.getSettings()), ask(() => window.api.getLocale())])
  const pref = settings?.themePref ?? 'system'
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  return {
    theme: pref === 'system' ? system : pref,
    textScale: settings ? (settings.appFontScale / 100) * (settings.uiFontSize / 14) : 1,
    words: locale === 'vi' ? WORDS.vi : WORDS.en
  }
}
