// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  DEFAULT_MODEL,
  DEFAULT_SETTINGS,
  modelLabelFromRaw,
  type AgentEngine,
  type EngineCapabilities,
  type ExternalEngine,
  type ModelId,
  type Session,
  type ThinkingMode
} from './protocol'

export const CODEX_PREFIX = 'codex:'
export const CODEX_DEFAULT_MODEL: ModelId = 'codex:default'
export const CODEX_DEFAULT_THINKING: ThinkingMode = 'high'
export const AGY_PREFIX = 'agy:'
export const AGY_DEFAULT_MODEL: ModelId = 'agy:default'
export const AGY_DEFAULT_THINKING: ThinkingMode = 'high'

export interface EngineEntry {
  readonly id: AgentEngine
  readonly name: string
  readonly prefix: '' | 'codex:' | 'agy:'
  unlistedLabel(model: ModelId): string
  readonly defaultModel: ModelId
  readonly defaultThinking: ThinkingMode
  readonly settingsKeys?: {
    model: 'codexModel' | 'antigravityModel'
    thinking: 'codexThinking' | 'antigravityThinking'
    compact: 'codexCompactAt' | 'antigravityCompactAt'
  }
  readonly capabilities: EngineCapabilities
}

export const ENGINE_IDS: readonly AgentEngine[] = ['claude', 'codex', 'antigravity']
export const EXTERNAL_ENGINES: readonly ExternalEngine[] = ['codex', 'antigravity']

export const ENGINES: Readonly<Record<AgentEngine, EngineEntry>> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    prefix: '',
    unlistedLabel: modelLabelFromRaw,
    defaultModel: DEFAULT_MODEL,
    defaultThinking: DEFAULT_SETTINGS.thinking,
    capabilities: {
      modes: ['default', 'acceptEdits', 'plan', 'auto', 'bypass'],
      liveMode: true,
      efforts: ['low', 'medium', 'high', 'extra', 'max', 'ultra'],
      steer: { withdrawable: true },
      skills: 'claude-disk',
      mcp: 'claude-disk',
      asides: true,
      keepsReadOnly: true,
      rewind: true,
      restoreFiles: true,
      fork: true,
      carryTo: ['codex', 'antigravity'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: true,
      stopEnds: false,
      idleCompact: true,
      remote: 'claude-bridge'
    }
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    prefix: CODEX_PREFIX,
    unlistedLabel: (model) => model.slice(CODEX_PREFIX.length),
    defaultModel: CODEX_DEFAULT_MODEL,
    defaultThinking: CODEX_DEFAULT_THINKING,
    settingsKeys: { model: 'codexModel', thinking: 'codexThinking', compact: 'codexCompactAt' },
    capabilities: {
      modes: ['acceptEdits', 'auto', 'bypass'],
      liveMode: false,
      efforts: ['low', 'medium', 'high', 'extra', 'ultra', 'persistent'],
      steer: { withdrawable: false },
      skills: 'engine',
      mcp: 'engine',
      asides: true,
      keepsReadOnly: true,
      rewind: true,
      restoreFiles: false,
      fork: true,
      carryTo: ['claude', 'antigravity'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: false,
      stopEnds: false,
      idleCompact: false,
      remote: 'codex-env'
    }
  },
  antigravity: {
    id: 'antigravity',
    name: 'Antigravity',
    prefix: AGY_PREFIX,
    unlistedLabel: (model) => model.slice(AGY_PREFIX.length).split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    defaultModel: AGY_DEFAULT_MODEL,
    defaultThinking: AGY_DEFAULT_THINKING,
    settingsKeys: { model: 'antigravityModel', thinking: 'antigravityThinking', compact: 'antigravityCompactAt' },
    capabilities: {
      modes: ['default', 'auto', 'bypass'],
      liveMode: true,
      efforts: ['low', 'medium', 'high', 'extra'],
      steer: { withdrawable: false },
      skills: 'engine',
      mcp: 'none',
      asides: true,
      keepsReadOnly: false,
      rewind: true,
      restoreFiles: false,
      fork: true,
      carryTo: ['claude', 'codex'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: false,
      stopEnds: 'commands',
      idleCompact: false,
      remote: 'session-command'
    }
  }
}

export const ENGINE_NAME: Readonly<Record<AgentEngine, string>> = {
  claude: ENGINES.claude.name,
  codex: ENGINES.codex.name,
  antigravity: ENGINES.antigravity.name
}

export const knownEngine = (s: { engine?: string | undefined }): boolean =>
  s.engine === undefined || Object.hasOwn(ENGINE_NAME, s.engine)

export const aName = (e: AgentEngine): string => `${/^[AEIOU]/.test(ENGINE_NAME[e]) ? 'an' : 'a'} ${ENGINE_NAME[e]}`

export const ENGINE_NAMES_RE = ENGINE_IDS.map((e) => ENGINE_NAME[e]).join('|')

type EngineFacts = Pick<Session, 'engine' | 'agentSessionId'>

function prefixed(id: string): AgentEngine | undefined {
  return EXTERNAL_ENGINES.find((e) => id.startsWith(ENGINES[e].prefix))
}

export function modelEngine(model: ModelId): AgentEngine {
  return prefixed(model) ?? 'claude'
}

export function agentSessionEngine(id: string | undefined): AgentEngine | undefined {
  return id === undefined ? undefined : (prefixed(id) ?? 'claude')
}

export function sessionEngine(s: EngineFacts): AgentEngine {
  return s.engine ?? agentSessionEngine(s.agentSessionId) ?? 'claude'
}

export function isClaudeSession(s: EngineFacts): boolean {
  return sessionEngine(s) === 'claude'
}

export const capsOf = (e: AgentEngine): EngineCapabilities => ENGINES[e].capabilities

export const forksAsText = (e: AgentEngine): boolean => e === 'antigravity'

export const offersRemote = (s: EngineFacts): boolean => capsOf(sessionEngine(s)).remote !== false

export function engineByName(name: string): AgentEngine | undefined {
  return ENGINE_IDS.find((e) => ENGINE_NAME[e] === name)
}

export function carryTargets(engine: AgentEngine): readonly AgentEngine[] {
  return capsOf(engine).carryTo
}

export function engineModelId(engine: AgentEngine, raw: string): ModelId {
  return modelEngine(raw) === engine ? raw : `${ENGINES[engine].prefix}${raw}`
}

export function enginesWith(has: (caps: EngineCapabilities) => boolean): AgentEngine[] {
  return ENGINE_IDS.filter((e) => has(capsOf(e)))
}

export function isExternalEngine(e: AgentEngine): e is ExternalEngine {
  return e !== 'claude'
}
