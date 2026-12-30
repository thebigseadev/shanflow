// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AccountFacts,
  AgentEngine,
  Density,
  ExternalEngine,
  FontSizeKey,
  ModelId,
  OptionOverrides,
  OptionPatch,
  PermissionMode,
  ProjectBrowserPick,
  KeySaveOutcome,
  ProviderId,
  ProviderSettings,
  ProviderStatus,
  RunOnlyEffort,
  SessionOptions,
  SessionSort,
  SupportedModel,
  ThemePref,
  ThinkingMode
} from '@shared/protocol'
import { DEFAULT_SETTINGS, isRunOnlyEffort } from '@shared/protocol'
import { profilesOn } from '@shared/browser-levels'
import { mergeOverrides, type NewViewPicks } from '@shared/options'
import { CODEX_DEFAULT_MODEL, CODEX_DEFAULT_THINKING } from '@shared/codex'
import { ENGINES, EXTERNAL_ENGINES, modelEngine } from '@shared/engines'
import type { State } from '../types'
import type { Slice, StoreGet, StoreSet } from './kit'
import { createConversationLimitsSlice, type ConversationLimitsSlice } from './conversation-limits'
import { advertisedWindow, sessionEngineOf } from '../context-window'
import { effectiveOptions } from '../effective-options'
import { applyDensity, applyTheme, resolveTheme } from '../helpers'
import { applyDocZoom, applyFontSizes } from '../../fontScale'
import { applyMutedContrast } from '../../mutedContrast'
import { trace } from '../../components/lib/trace'
import { bestEffort } from '../best-effort'
import { catalogStale, fetchSupportedModels } from '../model-catalog'

const log = trace('store')
const api = window.api

const ENGINE_BACKOFF_MS = [1000, 2000, 4000, 8000]

type ModelGap = 'list' | 'engine' | null

const lists = (s: State, engine: AgentEngine): boolean => s.supportedModels.some((m) => modelEngine(m.value) === engine)

function modelGap(s: State): ModelGap {
  if (!lists(s, 'claude')) return 'list'
  return EXTERNAL_ENGINES.some((e) => (s.engineAuth[e]?.modelCount ?? 0) > 0 && !lists(s, e)) ? 'engine' : null
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function reseedContextWindow(set: StoreSet, get: StoreGet, sessionId: string): void {
  const s = get()
  const prev = s.usage[sessionId]
  if (!prev || sessionEngineOf(s, sessionId) !== 'claude') return
  const contextWindow = advertisedWindow(s, sessionId)
  if (contextWindow === prev.contextWindow) return
  set({ usage: { ...s.usage, [sessionId]: { ...prev, contextWindow, percentage: undefined } } })
}

function dropReadBackFirePoint(set: StoreSet, get: StoreGet, sessionId: string): void {
  const prev = get().usage[sessionId]
  if (prev?.autoCompactAt == null) return
  set({ usage: { ...get().usage, [sessionId]: { ...prev, autoCompactAt: undefined } } })
}

function nextEphemeralEffort(
  prev: Record<string, RunOnlyEffort>,
  sid: string,
  thinking: ThinkingMode | null | undefined
): Record<string, RunOnlyEffort> {
  if (isRunOnlyEffort(thinking)) return { ...prev, [sid]: thinking }
  if (!(sid in prev)) return prev
  const next = { ...prev }
  delete next[sid]
  return next
}

export interface SettingsSlice extends ConversationLimitsSlice {
  account: AccountFacts
  theme: 'light' | 'dark'
  themePref: ThemePref
  density: Density
  appFontScale: number
  uiFontSize: number
  contentFontSize: number
  codeFontSize: number
  mutedTextContrast: number
  model: ModelId
  permissionMode: PermissionMode
  thinking: ThinkingMode
  autoCompactIdle: boolean
  autoCompactBackground: boolean
  autoCompactCeiling: number
  suggestNextSteps: boolean
  autoContinueAtReset: boolean
  updateAutomatically: boolean
  browserKeepCookies: boolean
  browserChrome: boolean
  newSessionEngine: AgentEngine
  codexModel: ModelId
  codexThinking: ThinkingMode
  antigravityModel?: ModelId | undefined
  antigravityThinking?: ThinkingMode | undefined
  codexCompactAt: number
  antigravityCompactAt: number
  outputStyle: string
  notifyOnNeedsYou: boolean
  notifyOnTurnEnd: boolean
  helperModel: ModelId
  sessionSort: SessionSort
  supportedModels: SupportedModel[]
  providers: ProviderStatus[]
  ephemeralEffort: Record<string, RunOnlyEffort>

  setNewSessionEngine(engine: AgentEngine): void
  setCodexModel(model: ModelId): void
  setCodexThinking(thinking: ThinkingMode): void
  setAntigravityModel(model: ModelId): void
  setAntigravityThinking(thinking: ThinkingMode): void
  setEngineCompactAt(engine: ExternalEngine, compactAt: number): void
  setOutputStyle(style: string): void
  listOutputStyles(sessionId: string): Promise<string[]>
  refreshAccount(): Promise<void>
  ensureSupportedModels(): Promise<void>
  recheckClaudeModels(only?: 'outdated'): Promise<void>
  setSupportedModels(models: SupportedModel[]): void
  setProviderKey(provider: ProviderId, key: string): Promise<KeySaveOutcome>
  cancelProviderKey(provider: ProviderId): Promise<void>
  clearProviderKey(provider: ProviderId): Promise<void>
  saveProviderSettings(provider: ProviderId, patch: ProviderSettings): Promise<void>
  toggleTheme(): void
  setThemePref(p: ThemePref): void
  setDensity(d: Density): void
  setAppFontScale(pct: number): void
  setFontSize(key: FontSizeKey, px: number): void
  setMutedTextContrast(pct: number): void
  setModel(m: ModelId): void
  setPermissionMode(m: PermissionMode): void
  setAutoCompactIdle(on: boolean): void
  setAutoCompactBackground(on: boolean): void
  setAutoCompactCeiling(tokens: number): void
  setSuggestNextSteps(on: boolean): void
  setAutoContinueAtReset(on: boolean): void
  setUpdateAutomatically(on: boolean): void
  setNotifyOnNeedsYou(on: boolean): void
  setNotifyOnTurnEnd(on: boolean): void
  setHelperModel(m: ModelId): void
  setSessionSort(m: SessionSort): void
  setThinking(m: ThinkingMode): void
  setSessionOption(sessionId: string, patch: OptionPatch): void
  setProjectSetting(projectId: string, patch: OptionPatch): void
  setDynamicWorkflows(projectId: string, value: 'on' | 'off' | null): void
  setBrowserKeepCookies(projectId: string, on: boolean | null): void
  setAppBrowserKeepCookies(on: boolean): void
  setBrowserChrome(projectId: string, on: boolean | null): void
  setBrowserPick(projectId: string, pick: ProjectBrowserPick): void
  forgetBrowserProfile(profileId: string): void
  setAppBrowserChrome(on: boolean): void
  effectiveOptions(sessionId: string | null, engine?: AgentEngine): SessionOptions
  newOpts: NewViewPicks
  setNewOpts(patch: NewViewPicks): void
}

export const createSettingsSlice: Slice<SettingsSlice> = (set, get, store) => ({
  ...createConversationLimitsSlice(set, get, store),
  account: {},
  theme: 'light',
  themePref: 'system',
  density: 'comfortable',
  appFontScale: DEFAULT_SETTINGS.appFontScale,
  uiFontSize: DEFAULT_SETTINGS.uiFontSize,
  contentFontSize: DEFAULT_SETTINGS.contentFontSize,
  codeFontSize: DEFAULT_SETTINGS.codeFontSize,
  mutedTextContrast: 0,
  model: DEFAULT_SETTINGS.model,
  permissionMode: DEFAULT_SETTINGS.permissionMode,
  thinking: DEFAULT_SETTINGS.thinking,
  autoCompactIdle: true,
  autoCompactBackground: false,
  autoCompactCeiling: 0,
  suggestNextSteps: true,
  autoContinueAtReset: true,
  updateAutomatically: true,
  browserKeepCookies: true,
  browserChrome: true,
  newSessionEngine: 'claude',
  newOpts: {},
  setNewOpts: (patch) => set((s) => ({ newOpts: { ...s.newOpts, ...patch } })),
  codexModel: CODEX_DEFAULT_MODEL,
  codexThinking: CODEX_DEFAULT_THINKING,
  antigravityModel: undefined,
  antigravityThinking: undefined,
  codexCompactAt: 0,
  antigravityCompactAt: 0,
  outputStyle: '',
  notifyOnNeedsYou: true,
  notifyOnTurnEnd: false,
  helperModel: 'haiku',
  sessionSort: 'time',
  supportedModels: [],
  providers: [],
  ephemeralEffort: {},

  setNewSessionEngine: (newSessionEngine) => {
    log('setNewSessionEngine', { engine: newSessionEngine })
    set({ newSessionEngine })
    bestEffort(api.saveSettings({ newSessionEngine }), 'saveSettings')
  },
  setCodexModel: (codexModel) => {
    log('setCodexModel', { model: codexModel })
    set({ codexModel })
    bestEffort(api.saveSettings({ codexModel }), 'saveSettings')
  },
  setCodexThinking: (codexThinking) => {
    if (isRunOnlyEffort(codexThinking)) return
    set({ codexThinking })
    bestEffort(api.saveSettings({ codexThinking }), 'saveSettings')
  },
  setAntigravityModel: (antigravityModel) => {
    set({ antigravityModel })
    bestEffort(api.saveSettings({ antigravityModel }), 'saveSettings')
  },
  setAntigravityThinking: (antigravityThinking) => {
    if (isRunOnlyEffort(antigravityThinking)) return
    set({ antigravityThinking })
    bestEffort(api.saveSettings({ antigravityThinking }), 'saveSettings')
  },
  setEngineCompactAt: (engine, compactAt) => {
    const key = ENGINES[engine].settingsKeys!.compact
    log('setEngineCompactAt', { engine, compactAt })
    set({ [key]: compactAt })
    bestEffort(api.saveSettings({ [key]: compactAt }), 'saveSettings')
  },
  setOutputStyle: (outputStyle) => {
    set({ outputStyle })
    bestEffort(api.saveSettings({ outputStyle }), 'saveSettings')
  },
  listOutputStyles: async (sessionId) => {
    const live = await api.listOutputStyles(sessionId).catch(() => [])
    if (live.length) return live
    if (!get().account.claude?.outputStyles) await get().refreshAccount()
    return get().account.claude?.outputStyles ?? ['default']
  },
  refreshAccount: async () => {
    try {
      set({ account: await api.getAccount() })
    } catch (err) {
      log.warn('getAccount-failed', { err: String(err) })
    }
  },

  async ensureSupportedModels() {
    const listed = modelGap(get()) === 'list' || catalogStale()
    if (listed) await fetchSupportedModels(get)
    for (const ms of listed ? ENGINE_BACKOFF_MS.slice(0, -1) : ENGINE_BACKOFF_MS) {
      if (modelGap(get()) !== 'engine') return
      await sleep(ms)
      await fetchSupportedModels(get)
    }
  },
  async recheckClaudeModels(only) {
    try {
      const models = await api.recheckClaudeModels(only)
      if (models.length > 0) get().setSupportedModels(models)
    } catch (err) {
      log.warn('recheckClaudeModels-failed', { err: String(err) })
    }
  },
  setSupportedModels: (models) => {
    set({ supportedModels: models })
    const s = get()
    let usage = s.usage
    for (const [sid, u] of Object.entries(s.usage)) {
      if (u.contextWindow > 0) continue
      const contextWindow = advertisedWindow(s, sid)
      if (contextWindow > 0) usage = { ...usage, [sid]: { ...u, contextWindow, percentage: undefined } }
    }
    if (usage !== s.usage) set({ usage })
  },
  async setProviderKey(provider, key) {
    log('api.setProviderKey', { provider })
    const { outcome, providers } = await api.setProviderKey(provider, key)
    set({ providers })
    if (outcome === 'saved' || outcome === 'unchecked') get().setSupportedModels(await api.getSupportedModels())
    return outcome
  },
  cancelProviderKey: (provider) => api.cancelProviderKey(provider),
  async clearProviderKey(provider) {
    log('api.clearProviderKey', { provider })
    set({ providers: await api.clearProviderKey(provider) })
    get().setSupportedModels(await api.getSupportedModels())
  },
  async saveProviderSettings(provider, patch) {
    log('api.saveProviderSettings', { provider, patch })
    set({ providers: await api.saveProviderSettings(provider, patch) })
    get().setSupportedModels(await api.getSupportedModels())
  },

  toggleTheme: () => {
    const pref: ThemePref = get().theme === 'dark' ? 'light' : 'dark'
    get().setThemePref(pref)
  },

  setThemePref: (pref) => {
    const theme = resolveTheme(pref)
    applyTheme(theme)
    set({ themePref: pref, theme })
    bestEffort(api.saveSettings({ themePref: pref }), 'saveSettings')
  },

  setDensity: (density) => {
    applyDensity(density)
    set({ density })
    bestEffort(api.saveSettings({ density }), 'saveSettings')
  },

  setAppFontScale: (pct) => {
    applyDocZoom(pct)
    set({ appFontScale: pct })
    bestEffort(api.saveSettings({ appFontScale: pct }), 'saveSettings')
  },

  setFontSize: (key, px) => {
    set({ [key]: px } as Pick<SettingsSlice, FontSizeKey>)
    applyFontSizes(get())
    bestEffort(api.saveSettings({ [key]: px }), 'saveSettings')
  },

  setMutedTextContrast: (pct) => {
    applyMutedContrast(pct)
    set({ mutedTextContrast: pct })
    bestEffort(api.saveSettings({ mutedTextContrast: pct }), 'saveSettings')
  },

  setModel: (model) => {
    log('setModel', { model })
    set({ model })
    const activeId = get().activeId
    if (activeId) reseedContextWindow(set, get, activeId)
    bestEffort(api.saveSettings({ model }), 'saveSettings')
  },
  setPermissionMode: (permissionMode) => {
    log('setPermissionMode', { permissionMode })
    set({ permissionMode })
    bestEffort(api.saveSettings({ permissionMode }), 'saveSettings')
  },
  setAutoCompactIdle: (autoCompactIdle) => {
    set({ autoCompactIdle })
    bestEffort(api.saveSettings({ autoCompactIdle }), 'saveSettings')
  },
  setAutoCompactBackground: (autoCompactBackground) => {
    set({ autoCompactBackground })
    bestEffort(api.saveSettings({ autoCompactBackground }), 'saveSettings')
  },
  setAutoCompactCeiling: (autoCompactCeiling) => {
    set({ autoCompactCeiling })
    bestEffort(api.saveSettings({ autoCompactCeiling }), 'saveSettings')
  },

  setSuggestNextSteps: (suggestNextSteps) => {
    set({ suggestNextSteps })
    bestEffort(api.saveSettings({ suggestNextSteps }), 'saveSettings')
  },
  setAutoContinueAtReset: (autoContinueAtReset) => {
    set({ autoContinueAtReset })
    bestEffort(api.saveSettings({ autoContinueAtReset }), 'saveSettings')
  },
  setUpdateAutomatically: (updateAutomatically) => {
    set({ updateAutomatically })
    bestEffort(api.saveSettings({ updateAutomatically }), 'saveSettings')
  },
  setNotifyOnNeedsYou: (notifyOnNeedsYou) => {
    set({ notifyOnNeedsYou })
    bestEffort(api.saveSettings({ notifyOnNeedsYou }), 'saveSettings')
  },
  setNotifyOnTurnEnd: (notifyOnTurnEnd) => {
    set({ notifyOnTurnEnd })
    bestEffort(api.saveSettings({ notifyOnTurnEnd }), 'saveSettings')
  },
  setHelperModel: (helperModel) => {
    set({ helperModel })
    bestEffort(api.saveSettings({ helperModel }), 'saveSettings')
  },

  setSessionSort: (sessionSort) => {
    if (sessionSort === 'none' && get().sessionSort !== 'none') get().seedManualOrder()
    set({ sessionSort })
    bestEffort(api.saveSettings({ sessionSort }), 'saveSettings')
  },

  setThinking: (thinking) => {
    if (isRunOnlyEffort(thinking)) return
    log('setThinking', { thinking })
    set({ thinking })
    bestEffort(api.saveSettings({ thinking }), 'saveSettings')
  },

  setSessionOption: (sessionId, patch) => {
    const ceilingBefore = get().effectiveOptions(sessionId).autoCompactCeiling
    set((s) => ({
      sessions: s.sessions.map((x) =>
        x.id === sessionId ? { ...x, options: mergeOverrides(x.options, patch) } : x
      ),
      ephemeralEffort:
        'thinking' in patch
          ? nextEphemeralEffort(s.ephemeralEffort, sessionId, patch.thinking)
          : s.ephemeralEffort
    }))
    if ('model' in patch) reseedContextWindow(set, get, sessionId)
    if (get().effectiveOptions(sessionId).autoCompactCeiling !== ceilingBefore)
      dropReadBackFirePoint(set, get, sessionId)
    bestEffort(api.saveSessionOptions(sessionId, patch), 'saveSessionOptions')
  },

  setProjectSetting: (projectId, patch) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, settings: mergeOverrides(p.settings, patch) } : p
      )
    }))
    const activeId = get().activeId
    if ('model' in patch && activeId) reseedContextWindow(set, get, activeId)
    bestEffort(api.saveProjectSettings(projectId, patch), 'saveProjectSettings')
  },

  setDynamicWorkflows: (projectId, value) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, dynamicWorkflows: value ?? undefined } : p
      )
    }))
    bestEffort(api.saveDynamicWorkflows(projectId, value), 'saveDynamicWorkflows')
  },

  setBrowserKeepCookies: (projectId, on) => {
    const was = get().projects.find((p) => p.id === projectId)?.browserKeepCookies
    const flag = (keep: boolean | undefined) => (s: State) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, browserKeepCookies: keep } : p))
    })
    set(flag(on ?? undefined))
    api.browserSetKeepCookies(projectId, on).catch(() => set(flag(was)))
  },

  setAppBrowserKeepCookies: (on) => {
    set({ browserKeepCookies: on })
    api.browserSetAppKeepCookies(on).catch(() => set({ browserKeepCookies: !on }))
  },

  setBrowserChrome: (projectId, on) => {
    set((s) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, browserChrome: on ?? undefined } : p))
    }))
    bestEffort(api.browserSetChrome(projectId, on), 'browserSetChrome')
  },

  setBrowserPick: (projectId, pick) => {
    set((s) => ({ projects: s.projects.map((p) => (p.id === projectId ? { ...p, ...pick } : p)) }))
    bestEffort(api.browserSetPick(projectId, pick), 'browserSetPick')
  },

  forgetBrowserProfile: (profileId) => {
    const kept = (get().chromeExtension?.profiles ?? []).filter((p) => p.id !== profileId)
    for (const project of get().projects) {
      if (!project.browserProfiles?.includes(profileId) || profilesOn(project, kept).length) continue
      get().setBrowserPick(project.id, { browserProfiles: undefined })
      get().setBrowserChrome(project.id, false)
    }
    bestEffort(api.chromeExtensionForget(profileId), 'chromeExtensionForget')
  },

  setAppBrowserChrome: (browserChrome) => {
    set({ browserChrome })
    bestEffort(api.saveSettings({ browserChrome }), 'saveSettings')
  },

  effectiveOptions: (sessionId, engine) => effectiveOptions(get(), sessionId, engine)
})
