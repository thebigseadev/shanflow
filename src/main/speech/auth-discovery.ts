// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type OpenAiSpeechCredential =
  | { kind: 'api-key'; apiKey: string; baseUrl?: string }
  | { kind: 'chatgpt-oauth'; accessToken: string; accountId?: string }

export type GeminiSpeechCredential =
  | { kind: 'api-key'; apiKey: string }
  | { kind: 'oauth'; accessToken: string }

export interface AuthDiscoveryDeps {
  homeDir?: string
  env?: NodeJS.ProcessEnv
  readFile?: (path: string) => string | undefined
  now?: () => number
}

function defaultReadFile(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readJson(path: string, readFile: (p: string) => string | undefined): Record<string, unknown> | undefined {
  const raw = readFile(path)
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

function readClaudeSettingsEnv(
  homeDir: string,
  env: NodeJS.ProcessEnv,
  readFile: (p: string) => string | undefined
): Record<string, string> {
  const dir = nonEmpty(env.CLAUDE_CONFIG_DIR) ?? join(homeDir, '.claude')
  const parsed = readJson(join(dir, 'settings.json'), readFile)
  const rawEnv = parsed?.env
  if (!rawEnv || typeof rawEnv !== 'object' || Array.isArray(rawEnv)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(rawEnv as Record<string, unknown>)) {
    const s = nonEmpty(v)
    if (s) out[k] = s
  }
  return out
}

interface CodexCustomProvider {
  baseUrl?: string | undefined
  envKey?: string | undefined
  bearerToken?: string | undefined
}

/**
 * Minimal parser for top-level `model_provider` and `[model_providers.<name>]`
 * entries in ~/.codex/config.toml.
 */
function readCodexCustomProvider(
  codexDir: string,
  readFile: (p: string) => string | undefined
): CodexCustomProvider | undefined {
  const raw = readFile(join(codexDir, 'config.toml'))
  if (!raw) return undefined

  let currentSection = ''
  let activeProvider: string | undefined
  const sections: Record<string, Record<string, string>> = {}

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    if (!line) continue
    const secMatch = /^\[([^\]]+)\]$/.exec(line)
    if (secMatch) {
      currentSection = secMatch[1]!.trim()
      continue
    }
    const kvMatch = /^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/.exec(line)
    if (!kvMatch) continue
    const key = kvMatch[1]!
    const rawVal = kvMatch[2]!.trim()
    const strMatch = /^["'](.*)["']$/.exec(rawVal)
    const value = strMatch ? strMatch[1]! : rawVal
    if (!currentSection && key === 'model_provider') {
      activeProvider = value
    } else if (currentSection) {
      sections[currentSection] ??= {}
      sections[currentSection]![key] = value
    }
  }

  if (!activeProvider) return undefined
  const providerSec =
    sections[`model_providers.${activeProvider}`] ??
    sections[`model_providers."${activeProvider}"`]
  if (!providerSec) return undefined
  return {
    baseUrl: nonEmpty(providerSec.base_url),
    envKey: nonEmpty(providerSec.env_key),
    bearerToken: nonEmpty(providerSec.experimental_bearer_token)
  }
}

export function discoverCodexCredential(deps: AuthDiscoveryDeps = {}): OpenAiSpeechCredential | undefined {
  const env = deps.env ?? process.env
  const homeDir = deps.homeDir ?? homedir()
  const readFile = deps.readFile ?? defaultReadFile
  const codexDir = nonEmpty(env.CODEX_HOME) ?? join(homeDir, '.codex')

  const auth = readJson(join(codexDir, 'auth.json'), readFile)
  const custom = readCodexCustomProvider(codexDir, readFile)

  if (custom?.baseUrl) {
    const token = custom.bearerToken ?? (custom.envKey ? nonEmpty(env[custom.envKey]) : undefined)
    if (token) {
      return { kind: 'api-key', apiKey: token, baseUrl: custom.baseUrl }
    }
  }

  const directKey = nonEmpty(auth?.OPENAI_API_KEY)
  if (directKey) {
    return {
      kind: 'api-key',
      apiKey: directKey,
      ...(custom?.baseUrl ? { baseUrl: custom.baseUrl } : {})
    }
  }

  const tokens = auth?.tokens
  if (tokens && typeof tokens === 'object' && !Array.isArray(tokens)) {
    const rec = tokens as Record<string, unknown>
    const accessToken = nonEmpty(rec.access_token)
    if (accessToken) {
      const accountId = nonEmpty(rec.account_id)
      return {
        kind: 'chatgpt-oauth',
        accessToken,
        ...(accountId ? { accountId } : {})
      }
    }
  }

  return undefined
}

export function discoverOpenAiCredential(
  storedKey: string | undefined,
  deps: AuthDiscoveryDeps = {}
): OpenAiSpeechCredential | undefined {
  const env = deps.env ?? process.env
  const homeDir = deps.homeDir ?? homedir()
  const readFile = deps.readFile ?? defaultReadFile

  const directStored = nonEmpty(storedKey)
  if (directStored) return { kind: 'api-key', apiKey: directStored }

  const envKey = nonEmpty(env.OPENAI_API_KEY)
  if (envKey) return { kind: 'api-key', apiKey: envKey }

  const claudeEnv = readClaudeSettingsEnv(homeDir, env, readFile)
  if (claudeEnv.OPENAI_API_KEY) return { kind: 'api-key', apiKey: claudeEnv.OPENAI_API_KEY }

  return discoverCodexCredential(deps)
}

export function discoverGeminiCredential(
  storedKey: string | undefined,
  deps: AuthDiscoveryDeps = {}
): GeminiSpeechCredential | undefined {
  const env = deps.env ?? process.env
  const homeDir = deps.homeDir ?? homedir()
  const readFile = deps.readFile ?? defaultReadFile
  const now = deps.now ?? Date.now

  const directStored = nonEmpty(storedKey)
  if (directStored) return { kind: 'api-key', apiKey: directStored }

  const envKey = nonEmpty(env.GEMINI_API_KEY) ?? nonEmpty(env.GOOGLE_API_KEY)
  if (envKey) return { kind: 'api-key', apiKey: envKey }

  const claudeEnv = readClaudeSettingsEnv(homeDir, env, readFile)
  const claudeKey = claudeEnv.GEMINI_API_KEY ?? claudeEnv.GOOGLE_API_KEY
  if (claudeKey) return { kind: 'api-key', apiKey: claudeKey }

  const oauth = readJson(join(homeDir, '.gemini', 'oauth_creds.json'), readFile)
  const accessToken = nonEmpty(oauth?.access_token)
  if (accessToken) {
    const expiry = typeof oauth?.expiry_date === 'number' ? oauth.expiry_date : undefined
    if (expiry === undefined || expiry > now() + 30_000) {
      return { kind: 'oauth', accessToken }
    }
  }

  return undefined
}
