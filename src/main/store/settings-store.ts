// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isAbsolute } from 'node:path'
import {
  DEFAULT_SETTINGS,
  FONT_SIZE_KEYS,
  FONT_SIZE_RANGE,
  type AppSettings,
  type ModelId,
  type OptionPatch,
  type Project,
  type Session
} from '@shared/protocol'
import { ENGINE_IDS } from '@shared/engines'
import { isLanguagePref } from '@shared/i18n/locales'
import { DEFAULT_SPEECH_LANGUAGE, isSpeechLanguage } from '@shared/speech'
import { mergeOverrides } from '@shared/options'
import type { Persistence } from './store'

type RawSettings = Partial<AppSettings> & {
  suggestModel?: ModelId
  expandThinking?: boolean
  viewerFontScale?: number
  promptSuggest?: boolean
}

function migrateLegacyKeys(raw: RawSettings, merged: AppSettings): void {
  if (raw.helperModel === undefined && raw.suggestModel !== undefined) {
    merged.helperModel = raw.suggestModel
  }
  if (raw.thinkingDisplay === undefined && raw.expandThinking !== undefined) {
    merged.thinkingDisplay = raw.expandThinking ? 'expanded' : 'collapsed'
  }
  const valid = ['low', 'medium', 'high', 'extra', 'max', 'ultra']
  if (!valid.includes(merged.thinking)) {
    const legacy: Record<string, AppSettings['thinking']> = {
      off: 'low',
      on: 'medium',
      harder: 'high',
      highest: 'max'
    }
    merged.thinking = legacy[merged.thinking] ?? 'high'
  }
}

function validateEnums(merged: AppSettings): void {
  if (!['hidden', 'collapsed', 'expanded'].includes(merged.thinkingDisplay)) {
    merged.thinkingDisplay = 'hidden'
  }
  if (merged.reviewDiffLayout !== 'unified' && merged.reviewDiffLayout !== 'split') {
    merged.reviewDiffLayout = 'unified'
  }
  if (
    merged.reviewDiffScope !== 'changes' &&
    merged.reviewDiffScope !== 'full' &&
    merged.reviewDiffScope !== 'raw'
  ) {
    merged.reviewDiffScope = 'changes'
  }
  if (merged.workedSections !== 'expanded') merged.workedSections = 'collapsed'
  if (merged.sessionEngineIcons !== 'always') merged.sessionEngineIcons = 'hover'
  if (merged.reviewMdView !== 'code' && merged.reviewMdView !== 'preview') {
    merged.reviewMdView = 'preview'
  }
  if (
    merged.reviewRecapMode !== 'brief' &&
    merged.reviewRecapMode !== 'files' &&
    merged.reviewRecapMode !== 'technical'
  ) {
    merged.reviewRecapMode = 'brief'
  }
}

function validateScales(merged: AppSettings): void {
  if (!Number.isFinite(merged.appFontScale) || merged.appFontScale < 50 || merged.appFontScale > 300) {
    merged.appFontScale = DEFAULT_SETTINGS.appFontScale
  }
  if (
    !Number.isFinite(merged.mutedTextContrast) ||
    merged.mutedTextContrast < 0 ||
    merged.mutedTextContrast > 100
  ) {
    merged.mutedTextContrast = 0
  }
}

function validateFontSizes(merged: AppSettings): void {
  for (const key of FONT_SIZE_KEYS) {
    const { min, max } = FONT_SIZE_RANGE[key]
    const v = merged[key]
    merged[key] =
      typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : DEFAULT_SETTINGS[key]
  }
}

const SAVED_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'extra']
const isWorkflowTier = (t: string | undefined): boolean => t === 'max' || t === 'ultra'

function validateEngineKeys(merged: AppSettings): void {
  if (merged.codexThinking !== undefined && !SAVED_EFFORTS.includes(merged.codexThinking)) delete merged.codexThinking
  if (merged.antigravityThinking !== undefined && !SAVED_EFFORTS.includes(merged.antigravityThinking)) delete merged.antigravityThinking
  if (merged.newSessionEngine !== undefined && !ENGINE_IDS.includes(merged.newSessionEngine)) delete merged.newSessionEngine
  if (merged.outputStyle !== undefined && typeof merged.outputStyle !== 'string') delete merged.outputStyle
  if (merged.computerUse !== undefined && merged.computerUse !== 'on' && merged.computerUse !== 'off') delete merged.computerUse
  if (merged.language !== undefined && !isLanguagePref(merged.language)) delete merged.language
  if (!isSpeechLanguage(merged.speechLanguage)) merged.speechLanguage = DEFAULT_SPEECH_LANGUAGE
  if (
    merged.speechFallbackProvider !== undefined &&
    merged.speechFallbackProvider !== 'openai' &&
    merged.speechFallbackProvider !== 'gemini'
  ) {
    delete merged.speechFallbackProvider
  }
  if (merged.speechDeviceId !== undefined && typeof merged.speechDeviceId !== 'string') {
    delete merged.speechDeviceId
  }
}

function withoutWorkflowTiers(partial: Partial<AppSettings>): Partial<AppSettings> {
  const { thinking, codexThinking, antigravityThinking, ...rest } = partial
  return {
    ...rest,
    ...(thinking !== undefined && !isWorkflowTier(thinking) ? { thinking } : {}),
    ...(codexThinking !== undefined && !isWorkflowTier(codexThinking) ? { codexThinking } : {}),
    ...(antigravityThinking !== undefined && !isWorkflowTier(antigravityThinking) ? { antigravityThinking } : {})
  }
}

function validatePaths(merged: AppSettings): void {
  const path: unknown = merged.codexBinaryPath
  if (path !== undefined && !(typeof path === 'string' && isAbsolute(path))) delete merged.codexBinaryPath
}

export class SettingsStore {
  private ephemeralEffort = new Map<string, 'max' | 'ultra'>()

  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public getSettings(): AppSettings {
    const { viewerFontScale: _retired, promptSuggest: _gone, ...raw } = this.data.settings as RawSettings
    const merged = { ...DEFAULT_SETTINGS, ...raw }
    migrateLegacyKeys(raw, merged)
    validateEnums(merged)
    validateEngineKeys(merged)
    validateScales(merged)
    validateFontSizes(merged)
    validatePaths(merged)
    return merged
  }

  public saveSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.getSettings(), ...withoutWorkflowTiers(partial) }
    this.persist.flush()
    return this.getSettings()
  }

  public saveProjectSettings(projectId: string, patch: OptionPatch): Project | undefined {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project) return undefined
    project.settings = mergeOverrides(project.settings, patch)
    this.persist.flush()
    return project
  }

  public saveSessionOptions(sessionId: string, patch: OptionPatch): Session | undefined {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    if (!session) return undefined
    let toPersist = patch
    if (patch.thinking === 'max' || patch.thinking === 'ultra') {
      this.ephemeralEffort.set(sessionId, patch.thinking)
      const { thinking: _ephemeral, ...rest } = patch
      toPersist = rest
    } else if ('thinking' in patch) {
      this.ephemeralEffort.delete(sessionId)
    }
    session.options = mergeOverrides(session.options, toPersist)
    this.persist.flush()
    return session
  }

  public getEphemeralEffort(sessionId: string): 'max' | 'ultra' | undefined {
    return this.ephemeralEffort.get(sessionId)
  }

  public dropEphemeralEffort(sessionId: string): void {
    this.ephemeralEffort.delete(sessionId)
  }

  public saveDynamicWorkflows(projectId: string, value: 'on' | 'off' | null): Project | undefined {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project) return undefined
    if (value === null) delete project.dynamicWorkflows
    else project.dynamicWorkflows = value
    this.persist.flush()
    return project
  }

  public saveBrowserKeepCookies(projectId: string, on: boolean): Project | undefined {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project) return undefined
    if (on) delete project.browserKeepCookies
    else project.browserKeepCookies = false
    this.persist.flush()
    return project
  }
}
