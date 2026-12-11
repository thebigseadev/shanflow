// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.

export interface SpeechLanguageOption {
  readonly code: string
  readonly label: string
  readonly nativeLabel: string
  readonly badge: string
}

export const DEFAULT_SPEECH_LANGUAGE = 'auto'

export const SPEECH_LANGUAGES: readonly SpeechLanguageOption[] = [
  { code: 'auto', label: 'Auto-detect', nativeLabel: 'Auto-detect', badge: 'Auto' },
  { code: 'en', label: 'English', nativeLabel: 'English', badge: 'EN' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt', badge: 'VI' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文', badge: 'ZH' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', badge: 'JA' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', badge: 'KO' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', badge: 'ES' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', badge: 'FR' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', badge: 'DE' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', badge: 'PT' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', badge: 'RU' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', badge: 'HI' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', badge: 'AR' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano', badge: 'IT' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands', badge: 'NL' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski', badge: 'PL' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', badge: 'TR' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย', badge: 'TH' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', badge: 'ID' }
] as const

const BY_CODE = new Map<string, SpeechLanguageOption>(SPEECH_LANGUAGES.map((l) => [l.code, l]))

export function isSpeechLanguage(code: string | undefined): code is string {
  return typeof code === 'string' && BY_CODE.has(code)
}

export function speechLanguageEntry(code: string | undefined): SpeechLanguageOption {
  return (code ? BY_CODE.get(code) : undefined) ?? SPEECH_LANGUAGES[0]!
}

export function speechLanguageBadge(code: string | undefined): string {
  return speechLanguageEntry(code).badge
}
