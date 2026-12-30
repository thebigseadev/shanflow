// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  type AgentEngine,
  type AppSettings,
  type ModelId,
  type SessionOptions,
  type OptionOverrides,
  type OptionPatch,
  type ThinkingMode
} from './protocol'
import { ENGINES, modelEngine } from './engines'
import { modeOnto, runMode } from './modes'

export interface OptionLayers {
  app: SessionOptions
  project?: OptionOverrides | undefined
  session?: OptionOverrides | undefined
  perCall?: OptionOverrides | undefined
}

export interface AppTier {
  model: ModelId
  thinking: ThinkingMode
  codexModel?: ModelId | undefined
  codexThinking?: ThinkingMode | undefined
  antigravityModel?: ModelId | undefined
  antigravityThinking?: ThinkingMode | undefined
  codexCompactAt?: number | undefined
  antigravityCompactAt?: number | undefined
}

export interface EngineTier {
  model?: ModelId | undefined
  thinking?: ThinkingMode | undefined
}

export function engineTier(engine: AgentEngine, tier: OptionOverrides | undefined): EngineTier {
  const keys = ENGINES[engine].settingsKeys
  const own = (m: ModelId | undefined): boolean => m !== undefined && modelEngine(m) === engine
  if (!keys) return { model: own(tier?.model) ? tier?.model : undefined, thinking: tier?.thinking }
  return { model: [tier?.[keys.model], tier?.model].find(own), thinking: tier?.[keys.thinking] }
}

export function engineDefaults(
  engine: AgentEngine,
  project: OptionOverrides | undefined,
  app: AppTier
): { model: ModelId; thinking: ThinkingMode } {
  const own = engineTier(engine, project)
  const base = engineTier(engine, app)
  return {
    model: engineModel(engine, [own.model, base.model]),
    thinking: own.thinking ?? base.thinking ?? ENGINES[engine].defaultThinking
  }
}

export type NewViewPicks = OptionOverrides & { modeOn?: AgentEngine | undefined }

export function newViewOptions(engine: AgentEngine, picks: NewViewPicks): OptionOverrides {
  const keys = ENGINES[engine].settingsKeys
  const { model, thinking } = keys ? { model: picks[keys.model], thinking: picks[keys.thinking] } : picks
  const permissionMode = picks.permissionMode && modeOnto(picks.modeOn ?? 'claude', engine, picks.permissionMode)
  return Object.fromEntries(Object.entries({ model, thinking, permissionMode }).filter(([, v]) => v !== undefined))
}

export function resolveSessionOptions(engine: AgentEngine, layers: OptionLayers): SessionOptions {
  const { app, project, session, perCall } = layers
  const resolved = resolveOptions(app, project, session, perCall)
  const defaults = engineDefaults(engine, project, app)
  const model = engineModel(engine, [perCall?.model, session?.model, defaults.model])
  if (engine === 'claude') return { ...resolved, model, network: undefined }
  const compact = ENGINES[engine].settingsKeys!.compact
  return {
    ...resolved,
    model,
    thinking: perCall?.thinking ?? session?.thinking ?? defaults.thinking,
    compactAt: perCall?.compactAt ?? session?.compactAt ?? project?.[compact] ?? (app[compact] || undefined),
    ...(engine === 'codex' && project?.codexSkillsOff ? { codexSkillsOff: project.codexSkillsOff } : {}),
    permissionMode: runMode(engine, resolved.permissionMode),
    fallbackModel: undefined,
    skills: undefined,
    skillsOff: undefined,
    outputStyle: undefined
  }
}

export function appOptionLayer(app: AppSettings): SessionOptions {
  return {
    model: app.model,
    permissionMode: app.permissionMode,
    thinking: app.thinking,
    autoCompactIdle: app.autoCompactIdle,
    autoCompactCeiling: app.autoCompactCeiling,
    codexModel: app.codexModel,
    codexThinking: app.codexThinking,
    antigravityModel: app.antigravityModel,
    antigravityThinking: app.antigravityThinking,
    codexCompactAt: app.codexCompactAt,
    antigravityCompactAt: app.antigravityCompactAt,
    outputStyle: app.outputStyle || undefined
  }
}

export const STAMPED_OPTIONS = ['model', 'thinking', 'permissionMode'] as const

export function stampedOptions(
  engine: AgentEngine,
  app: AppSettings,
  project: OptionOverrides | undefined,
  session: OptionOverrides | undefined
): OptionOverrides {
  const { model, thinking, permissionMode } = resolveSessionOptions(engine, { app: appOptionLayer(app), project, session })
  return { ...session, model, thinking, permissionMode }
}

function engineModel(engine: AgentEngine, cascade: (ModelId | undefined)[]): ModelId {
  const own = cascade.find((m) => m !== undefined && modelEngine(m) === engine)
  return own ?? ENGINES[engine].defaultModel
}

export function resolveOptions(
  appDefault: SessionOptions,
  project?: OptionOverrides,
  session?: OptionOverrides,
  perCall?: OptionOverrides
): SessionOptions {
  const pick = <K extends keyof SessionOptions>(k: K): SessionOptions[K] =>
    (perCall?.[k] ?? session?.[k] ?? project?.[k] ?? appDefault[k]) as SessionOptions[K]
  const projectOrApp = <K extends keyof SessionOptions>(k: K): SessionOptions[K] =>
    (project?.[k] ?? appDefault[k]) as SessionOptions[K]
  const sessionOnly = <K extends keyof SessionOptions>(k: K): SessionOptions[K] => (perCall?.[k] ?? session?.[k]) as SessionOptions[K]
  return {
    model: pick('model'),
    permissionMode: pick('permissionMode'),
    thinking: pick('thinking'),
    autoCompactIdle: pick('autoCompactIdle'),
    autoCompactCeiling: pick('autoCompactCeiling'),
    thinkingDisplay: pick('thinkingDisplay'),
    ...skillTier([perCall, session, project, appDefault]),
    fallbackModel: pick('fallbackModel'),
    network: projectOrApp('network'),
    outputStyle: pick('outputStyle'),
    fastMode: sessionOnly('fastMode'),
    browserProfile: sessionOnly('browserProfile'),
    mcpOff: sessionOnly('mcpOff')
  }
}

function skillTier(tiers: (OptionOverrides | undefined)[]): Pick<SessionOptions, 'skills' | 'skillsOff'> {
  const tier = tiers.find((t) => t?.skillsOff !== undefined || t?.skills !== undefined)
  return tier?.skillsOff !== undefined ? { skills: undefined, skillsOff: tier.skillsOff } : { skills: tier?.skills, skillsOff: undefined }
}

export function mergeOverrides(
  prev: OptionOverrides | undefined,
  patch: OptionPatch
): OptionOverrides | undefined {
  const next: OptionOverrides = { ...prev }
  for (const [k, v] of Object.entries(patch) as [keyof OptionOverrides, unknown][]) {
    if (v === null || v === undefined) delete next[k]
    else next[k] = v as never
  }
  return Object.keys(next).length ? next : undefined
}
