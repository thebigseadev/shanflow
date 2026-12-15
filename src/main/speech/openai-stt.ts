// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SpeechTranscribeResponse } from '@shared/protocol'

export interface OpenAiSttOptions {
  apiKey: string
  baseUrl: string
  audio: Uint8Array
  mimeType: string
  language?: string
  model?: string
  fetchImpl?: typeof fetch
}

const DEFAULT_OPENAI_STT_MODEL = 'gpt-4o-mini-transcribe'
const FALLBACK_OPENAI_STT_MODEL = 'whisper-1'
const CHATGPT_TRANSCRIBE_ENDPOINT = 'https://chatgpt.com/backend-api/transcribe'
const REQUEST_TIMEOUT_MS = 45_000

export interface ChatGptOAuthSttOptions {
  accessToken: string
  accountId?: string
  endpoint?: string
  audio: Uint8Array
  mimeType: string
  language?: string
  fetchImpl?: typeof fetch
}

export function audioExtensionForMime(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (base === 'audio/mp4' || base === 'audio/m4a' || base === 'audio/x-m4a') return 'm4a'
  if (base === 'audio/ogg') return 'ogg'
  if (base === 'audio/wav' || base === 'audio/wave' || base === 'audio/x-wav') return 'wav'
  if (base === 'audio/mpeg' || base === 'audio/mp3') return 'mp3'
  if (base === 'audio/flac') return 'flac'
  return 'webm'
}

async function callTranscription(
  opts: OpenAiSttOptions,
  model: string
): Promise<{ status: number; bodyText: string; ok: boolean }> {
  const fetchFn = opts.fetchImpl ?? fetch
  const endpoint = `${opts.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`
  const ext = audioExtensionForMime(opts.mimeType)
  const cleanMime = opts.mimeType.split(';')[0]?.trim() || 'audio/webm'
  const copy = new Uint8Array(opts.audio.byteLength)
  copy.set(opts.audio)
  const blob = new Blob([copy], { type: cleanMime })

  const form = new FormData()
  form.append('file', blob, `voice.${ext}`)
  form.append('model', model)
  if (opts.language && opts.language !== 'auto') {
    form.append('language', opts.language)
  }

  const res = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.apiKey}`
    },
    body: form,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })
  const bodyText = await res.text()
  return { status: res.status, bodyText, ok: res.ok }
}

function parseErrorMessage(bodyText: string, status: number, fallbackLabel = 'OpenAI'): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string }; detail?: string }
    if (typeof parsed.error?.message === 'string' && parsed.error.message.trim()) {
      return parsed.error.message.trim()
    }
    if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail.trim()
    }
  } catch {
    // ignore non-JSON error body
  }
  return `${fallbackLabel} transcription failed (HTTP ${status}).`
}

export async function transcribeWithChatGptOAuth(
  opts: ChatGptOAuthSttOptions
): Promise<SpeechTranscribeResponse> {
  const fetchFn = opts.fetchImpl ?? fetch
  const endpoint = opts.endpoint ?? CHATGPT_TRANSCRIBE_ENDPOINT
  const ext = audioExtensionForMime(opts.mimeType)
  const cleanMime = opts.mimeType.split(';')[0]?.trim() || 'audio/webm'
  const copy = new Uint8Array(opts.audio.byteLength)
  copy.set(opts.audio)
  const blob = new Blob([copy], { type: cleanMime })

  const form = new FormData()
  form.append('file', blob, `voice.${ext}`)
  if (opts.language && opts.language !== 'auto') {
    form.append('language', opts.language)
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.accessToken}`,
    Accept: 'application/json'
  }
  if (opts.accountId) {
    headers['ChatGPT-Account-Id'] = opts.accountId
  }

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    const bodyText = await res.text()
    if (!res.ok) {
      if (res.status === 401) {
        return {
          ok: false,
          code: 'provider-error',
          provider: 'openai',
          message: 'ChatGPT OAuth session expired. Re-authenticate Codex to refresh your session.'
        }
      }
      return {
        ok: false,
        code: 'provider-error',
        provider: 'openai',
        message: parseErrorMessage(bodyText, res.status, 'ChatGPT')
      }
    }

    let text = ''
    let detectedLanguage: string | undefined
    try {
      const parsed = JSON.parse(bodyText) as { text?: unknown; language?: unknown }
      text = typeof parsed.text === 'string' ? parsed.text.trim() : ''
      detectedLanguage = typeof parsed.language === 'string' ? parsed.language : undefined
    } catch {
      text = bodyText.trim()
    }
    return {
      ok: true,
      text,
      provider: 'openai',
      ...(detectedLanguage ? { detectedLanguage } : {})
    }
  } catch (err) {
    return {
      ok: false,
      code: 'network',
      provider: 'openai',
      message: err instanceof Error ? err.message : String(err)
    }
  }
}

export async function transcribeWithOpenAi(opts: OpenAiSttOptions): Promise<SpeechTranscribeResponse> {
  const primaryModel = opts.model ?? DEFAULT_OPENAI_STT_MODEL
  try {
    let res = await callTranscription(opts, primaryModel)
    if (!res.ok && primaryModel === DEFAULT_OPENAI_STT_MODEL && (res.status === 400 || res.status === 404)) {
      res = await callTranscription(opts, FALLBACK_OPENAI_STT_MODEL)
    }
    if (!res.ok) {
      return {
        ok: false,
        code: 'provider-error',
        provider: 'openai',
        message: parseErrorMessage(res.bodyText, res.status)
      }
    }
    const parsed = JSON.parse(res.bodyText) as { text?: unknown; language?: unknown }
    const text = typeof parsed.text === 'string' ? parsed.text.trim() : ''
    const detectedLanguage = typeof parsed.language === 'string' ? parsed.language : undefined
    return {
      ok: true,
      text,
      provider: 'openai',
      ...(detectedLanguage ? { detectedLanguage } : {})
    }
  } catch (err) {
    return {
      ok: false,
      code: 'network',
      provider: 'openai',
      message: err instanceof Error ? err.message : String(err)
    }
  }
}
