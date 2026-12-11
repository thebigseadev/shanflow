// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SpeechTranscribeResponse } from '@shared/protocol'
import { speechLanguageEntry } from '@shared/speech'

export interface GeminiSttOptions {
  apiKey?: string
  oauthAccessToken?: string
  baseUrl?: string
  audio: Uint8Array
  mimeType: string
  language?: string
  model?: string
  fetchImpl?: typeof fetch
}

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_GEMINI_STT_MODEL = 'gemini-2.5-flash'
const REQUEST_TIMEOUT_MS = 45_000

export function geminiNativeBaseUrl(configuredBaseUrl?: string): string {
  const raw = configuredBaseUrl?.trim()
  if (!raw) return DEFAULT_GEMINI_BASE_URL
  return raw.replace(/\/openai\/?$/i, '').replace(/\/+$/, '')
}

function buildInstruction(language?: string): string {
  if (language && language !== 'auto') {
    const entry = speechLanguageEntry(language)
    return `Transcribe the spoken audio verbatim in ${entry.label} (${entry.code}). Output only the plain transcript text with proper punctuation and no commentary, labels, or markdown.`
  }
  return 'Transcribe the spoken audio verbatim in the language spoken. Output only the plain transcript text with proper punctuation and no commentary, labels, or markdown.'
}

function parseErrorMessage(bodyText: string, status: number): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } }
    if (typeof parsed.error?.message === 'string' && parsed.error.message.trim()) {
      return parsed.error.message.trim()
    }
  } catch {
    // ignore non-JSON error body
  }
  return `Gemini transcription failed (HTTP ${status}).`
}

export async function transcribeWithGemini(opts: GeminiSttOptions): Promise<SpeechTranscribeResponse> {
  const fetchFn = opts.fetchImpl ?? fetch
  const baseUrl = geminiNativeBaseUrl(opts.baseUrl)
  const model = opts.model ?? DEFAULT_GEMINI_STT_MODEL
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`
  const cleanMime = opts.mimeType.split(';')[0]?.trim() || 'audio/webm'
  const base64Audio = Buffer.from(opts.audio).toString('base64')

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  }
  if (opts.oauthAccessToken) {
    headers.Authorization = `Bearer ${opts.oauthAccessToken}`
  } else if (opts.apiKey) {
    headers['x-goog-api-key'] = opts.apiKey
  }

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: buildInstruction(opts.language) },
              {
                inline_data: {
                  mime_type: cleanMime,
                  data: base64Audio
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0
        }
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })

    const bodyText = await res.text()
    if (!res.ok) {
      return {
        ok: false,
        code: 'provider-error',
        provider: 'gemini',
        message: parseErrorMessage(bodyText, res.status)
      }
    }

    const parsed = JSON.parse(bodyText) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>
    }
    const parts = parsed.candidates?.[0]?.content?.parts ?? []
    const text = parts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('')
      .trim()

    return {
      ok: true,
      text,
      provider: 'gemini'
    }
  } catch (err) {
    return {
      ok: false,
      code: 'network',
      provider: 'gemini',
      message: err instanceof Error ? err.message : String(err)
    }
  }
}
