// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AppSettings,
  ProviderId,
  SpeechCloudProvider,
  SpeechTranscribeRequest,
  SpeechTranscribeResponse
} from '@shared/protocol'
import { PROVIDERS, effectiveBaseUrl, isSecureUpstream, parseProviderModel } from '@shared/providers'
import {
  discoverGeminiCredential,
  discoverOpenAiCredential,
  type AuthDiscoveryDeps,
  type GeminiSpeechCredential,
  type OpenAiSpeechCredential
} from './auth-discovery'
import { transcribeWithGemini, geminiNativeBaseUrl } from './gemini-stt'
import { transcribeWithChatGptOAuth, transcribeWithOpenAi } from './openai-stt'

export interface SpeechServiceDeps {
  getSettings(): AppSettings
  getProviderKey(provider: ProviderId): string | undefined
  env?: NodeJS.ProcessEnv
  resolveEnv?: () => Promise<NodeJS.ProcessEnv>
  homeDir?: string
  readFile?: (path: string) => string | undefined
  now?: () => number
  fetchImpl?: typeof fetch
}

export function resolveSpeechProvider(
  req: Pick<SpeechTranscribeRequest, 'engine' | 'model'>,
  settings: Pick<AppSettings, 'speechFallbackProvider'>,
  hasCred: (p: SpeechCloudProvider) => boolean
): SpeechCloudProvider {
  if (req.engine === 'codex') return 'openai'
  if (req.engine === 'antigravity') return 'gemini'
  if (req.model) {
    const parsed = parseProviderModel(req.model)
    if (parsed.provider === 'openai' || parsed.provider === 'gemini') {
      return parsed.provider
    }
  }
  if (settings.speechFallbackProvider && hasCred(settings.speechFallbackProvider)) {
    return settings.speechFallbackProvider
  }
  if (hasCred('openai')) return 'openai'
  if (hasCred('gemini')) return 'gemini'
  return settings.speechFallbackProvider ?? 'openai'
}

export function createSpeechService(deps: SpeechServiceDeps) {
  const getEffectiveEnv = async (): Promise<NodeJS.ProcessEnv> => {
    const base = deps.env ?? process.env
    if (!deps.resolveEnv) return base
    try {
      const shellEnv = await deps.resolveEnv()
      return { ...shellEnv, ...base }
    } catch {
      return base
    }
  }

  return {
    async transcribe(req: SpeechTranscribeRequest): Promise<SpeechTranscribeResponse> {
      if (!req.audio || req.audio.byteLength === 0) {
        return {
          ok: false,
          code: 'empty-audio',
          message: 'No audio was recorded.'
        }
      }

      const settings = deps.getSettings()
      const env = await getEffectiveEnv()
      const discovery: AuthDiscoveryDeps = {
        env,
        ...(deps.homeDir !== undefined ? { homeDir: deps.homeDir } : {}),
        ...(deps.readFile !== undefined ? { readFile: deps.readFile } : {}),
        ...(deps.now !== undefined ? { now: deps.now } : {})
      }

      const openAiCred: OpenAiSpeechCredential | undefined = discoverOpenAiCredential(
        deps.getProviderKey('openai'),
        discovery
      )
      const geminiCred: GeminiSpeechCredential | undefined = discoverGeminiCredential(
        deps.getProviderKey('gemini'),
        discovery
      )

      const hasCred = (p: SpeechCloudProvider): boolean =>
        p === 'openai' ? Boolean(openAiCred) : Boolean(geminiCred)

      const preferred = resolveSpeechProvider(req, settings, hasCred)
      const provider: SpeechCloudProvider = hasCred(preferred)
        ? preferred
        : preferred === 'openai' && geminiCred
          ? 'gemini'
          : preferred === 'gemini' && openAiCred
            ? 'openai'
            : preferred

      const language = req.language ?? settings.speechLanguage ?? 'auto'

      if (provider === 'openai' && openAiCred) {
        if (openAiCred.kind === 'chatgpt-oauth') {
          return transcribeWithChatGptOAuth({
            accessToken: openAiCred.accessToken,
            ...(openAiCred.accountId ? { accountId: openAiCred.accountId } : {}),
            audio: req.audio,
            mimeType: req.mimeType,
            language,
            ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {})
          })
        }

        const providerSettings = settings.providers.openai
        const targetBase = openAiCred.baseUrl ?? effectiveBaseUrl(PROVIDERS.openai, providerSettings)
        if (!isSecureUpstream(targetBase) && !providerSettings?.allowInsecureHost) {
          return {
            ok: false,
            code: 'unsupported-host',
            provider: 'openai',
            message: `Refusing to send audio over insecure HTTP host (${targetBase}).`
          }
        }
        return transcribeWithOpenAi({
          apiKey: openAiCred.apiKey,
          baseUrl: targetBase,
          audio: req.audio,
          mimeType: req.mimeType,
          language,
          ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {})
        })
      }

      if (provider === 'gemini' && geminiCred) {
        const providerSettings = settings.providers.gemini
        const configuredBase = effectiveBaseUrl(PROVIDERS.gemini, providerSettings)
        const targetBase = geminiNativeBaseUrl(configuredBase)
        if (!isSecureUpstream(targetBase) && !providerSettings?.allowInsecureHost) {
          return {
            ok: false,
            code: 'unsupported-host',
            provider: 'gemini',
            message: `Refusing to send audio over insecure HTTP host (${targetBase}).`
          }
        }
        return transcribeWithGemini({
          ...(geminiCred.kind === 'oauth'
            ? { oauthAccessToken: geminiCred.accessToken }
            : { apiKey: geminiCred.apiKey }),
          baseUrl: targetBase,
          audio: req.audio,
          mimeType: req.mimeType,
          language,
          ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {})
        })
      }

      const label = preferred === 'openai' ? 'OpenAI' : 'Google Gemini'
      const reason =
        req.engine === 'claude'
          ? `Claude has no native audio API. Sign in with Codex or add an ${label} API key in Settings to use voice input.`
          : `Add your ${label} API key in Settings (or sign in with Codex) to use voice input with ${req.engine === 'codex' ? 'Codex' : 'Antigravity'}.`
      return {
        ok: false,
        code: 'missing-key',
        provider: preferred,
        message: reason
      }
    }
  }
}
