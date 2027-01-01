// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { basename } from 'path'
import {
  asProjectId,
  DEFAULT_WORKSPACE_ID,
  isRunOnlyEffort,
  LARGE_CONTEXT_WINDOW,
  SCHEMA_VERSION,
  SETTINGS_SCHEMA_VERSION,
  WORKSPACE_COLORS,
  type AppSettings,
  type Project,
  type Session,
  type Workspace,
  type WorkspaceColor
} from '@shared/protocol'
import { logger } from '../platform/logger'
import type { CollectionName, StoreShape, ValueName } from './store'

const stlog = logger('store')

const MODEL_ALIAS_MIGRATION: Record<string, string> = {
  'opus[1m]': 'opus',
  'opus-1m': 'opus',
  'sonnet[1m]': 'sonnet',
  'sonnet-1m': 'sonnet',
  'sonnet-4-6-1m': 'sonnet',
  'opus-4-7': 'default',
  'claude-fable-5-1[1m]': 'fable',
  'claude-fable-5-2': 'fable'
}
const migrateModelId = (m: string | undefined): string | undefined =>
  m && m in MODEL_ALIAS_MIGRATION ? MODEL_ALIAS_MIGRATION[m] : m

type ThinkingTier = { thinking?: string | undefined; codexThinking?: string | undefined; antigravityThinking?: string | undefined }
const THINKING_KEYS = ['thinking', 'codexThinking', 'antigravityThinking'] as const

function withoutRunOnlyEffort<Tier extends ThinkingTier>(tier: Tier): Tier {
  const runOnly = THINKING_KEYS.filter((key) => isRunOnlyEffort(tier[key]))
  return runOnly.length === 0 ? tier : { ...tier, ...Object.fromEntries(runOnly.map((key) => [key, 'high'])) }
}

export function savedForm(name: CollectionName | ValueName, value: unknown): unknown {
  if (name === 'settings') return withoutRunOnlyEffort(value as ThinkingTier)
  if (name === 'sessions') return withTierSaved(value as Session, 'options')
  if (name === 'projects') return withTierSaved(value as Project, 'settings')
  return value
}

function withTierSaved<Row extends { [Key in Name]?: ThinkingTier | undefined }, Name extends string>(row: Row, name: Name): Row {
  const tier = row[name]
  return tier === undefined ? row : { ...row, [name]: withoutRunOnlyEffort(tier) }
}

function migrateLegacyContextWindow(session: Session): boolean {
  const legacy = session as Session & { lastContextWindow?: number }
  if (legacy.lastContextWindow === undefined) return false
  if (legacy.lastContextWindow >= LARGE_CONTEXT_WINDOW && !session.lastModelWindow)
    session.lastModelWindow = legacy.lastContextWindow
  delete legacy.lastContextWindow
  return true
}

export function nextWorkspaceColor(workspaces: readonly Workspace[]): WorkspaceColor {
  const worn = new Set(workspaces.map((w) => w.color))
  return WORKSPACE_COLORS.find((c) => !worn.has(c)) ?? WORKSPACE_COLORS[workspaces.length % WORKSPACE_COLORS.length]!
}

function colorWorkspaces(data: StoreShape): boolean {
  let changed = false
  for (const ws of data.workspaces) {
    if (ws.color) continue
    ws.color = nextWorkspaceColor(data.workspaces)
    changed = true
  }
  return changed
}

export function normalizeTabs(data: StoreShape): boolean {
  const before = JSON.stringify(data.workspaceTabs)
  const tabs = data.workspaceTabs
  if (!tabs || !Array.isArray(tabs.openIds)) {
    data.workspaceTabs = { openIds: [DEFAULT_WORKSPACE_ID], activeId: DEFAULT_WORKSPACE_ID }
  }
  const ids = new Set(data.workspaces.map((w) => w.id))
  let openIds = data.workspaceTabs.openIds.filter((id) => ids.has(id))
  if (!openIds.includes(DEFAULT_WORKSPACE_ID)) openIds = [DEFAULT_WORKSPACE_ID, ...openIds]
  let activeId = data.workspaceTabs.activeId
  if (!openIds.includes(activeId)) activeId = openIds[0] ?? DEFAULT_WORKSPACE_ID
  data.workspaceTabs = { openIds, activeId }
  return JSON.stringify(data.workspaceTabs) !== before
}

export function schemaVersionOf(root: { schemaVersion?: number }): number {
  return root.schemaVersion ?? 1
}

export function migrateStore(data: StoreShape): boolean {
  let changed = false
  for (const session of data.sessions) {
    if (session.status !== 'idle' && session.status !== 'error') {
      session.status = 'idle'
      changed = true
    }
  }
  if (!data.workspaces.some((w) => w.id === DEFAULT_WORKSPACE_ID)) {
    data.workspaces.unshift({
      id: DEFAULT_WORKSPACE_ID,
      name: 'Personal',
      isDefault: true,
      createdAt: Date.now(),
      schemaVersion: SCHEMA_VERSION
    })
    changed = true
  }
  for (const session of data.sessions) {
    if (session.projectId) continue
    let project = data.projects.find((p) => p.path === session.projectPath)
    if (!project) {
      project = {
        id: asProjectId(randomUUID()),
        name: basename(session.projectPath) || session.projectPath,
        path: session.projectPath,
        addedAt: Date.now(),
        workspaceId: DEFAULT_WORKSPACE_ID,
        schemaVersion: SCHEMA_VERSION
      }
      data.projects.push(project)
    }
    session.projectId = project.id
    changed = true
  }
  for (const project of data.projects) {
    if (!project.workspaceId) {
      project.workspaceId = DEFAULT_WORKSPACE_ID
      changed = true
    }
  }
  if (normalizeTabs(data)) changed = true
  if (colorWorkspaces(data)) changed = true
  const s = data.settings as Partial<AppSettings>
  let modelMigrated = 0
  for (const key of ['model', 'helperModel'] as const) {
    const next = migrateModelId(s[key])
    if (next && next !== s[key]) {
      s[key] = next
      changed = true
      modelMigrated++
    }
  }
  for (const project of data.projects) {
    const next = migrateModelId(project.settings?.model)
    if (project.settings && next && next !== project.settings.model) {
      project.settings.model = next
      changed = true
      modelMigrated++
    }
  }
  for (const session of data.sessions) {
    const next = migrateModelId(session.options?.model)
    if (session.options && next && next !== session.options.model) {
      session.options.model = next
      changed = true
      modelMigrated++
    }
  }
  if (modelMigrated > 0) stlog.info(`migrated ${modelMigrated} persisted model id(s) → SDK values`)
  const RETIRED_MODE = 'bypassAll'
  const demoteRetiredMode = (o: { permissionMode?: string } | undefined): boolean => {
    if (o?.permissionMode !== RETIRED_MODE) return false
    o.permissionMode = 'bypass'
    return true
  }
  let sanitized = 0
  if (demoteRetiredMode(data.settings as { permissionMode?: string })) sanitized++
  for (const project of data.projects) if (demoteRetiredMode(project.settings)) sanitized++
  for (const session of data.sessions) if (demoteRetiredMode(session.options)) sanitized++
  if (sanitized > 0) {
    changed = true
    stlog.info(`sanitized ${sanitized} persisted retired permission mode(s) → 'bypass' (FR-48b)`)
  }
  let windows = 0
  for (const session of data.sessions) if (migrateLegacyContextWindow(session)) windows++
  if (windows > 0) {
    changed = true
    stlog.info(`migrated ${windows} persisted lastContextWindow(s) → lastModelWindow`)
  }
  if (dropRetiredLensState(data)) changed = true
  if (dropRetiredQueueAutomation(data)) changed = true
  if (migrateNewSessionDefaults(data)) changed = true
  return changed
}

function migrateNewSessionDefaults(data: StoreShape): boolean {
  const s = data.settings as Partial<AppSettings>
  if (s.schemaVersion === undefined || s.schemaVersion >= SETTINGS_SCHEMA_VERSION) return false
  if (s.schemaVersion < 2 && s.thinking === 'high') s.thinking = 'medium'
  if (s.schemaVersion < 3 && s.autoCompactIdle === false) s.autoCompactIdle = true
  if (s.schemaVersion < 4 && s.model === 'default') s.model = 'opus'
  if (s.schemaVersion < 5 && s.sessionEngineIcons === 'hover') s.sessionEngineIcons = 'always'
  s.schemaVersion = SETTINGS_SCHEMA_VERSION
  return true
}

function dropRetiredQueueAutomation(data: StoreShape): boolean {
  const layers: Array<object | undefined> = [
    data.settings,
    ...data.projects.map((p) => p.settings),
    ...data.sessions.map((s) => s.options)
  ]
  let dropped = 0
  for (const layer of layers) {
    const o = layer as { queueRelevance?: unknown; autoSteerRelevance?: unknown } | undefined
    if (!o || (o.queueRelevance === undefined && o.autoSteerRelevance === undefined)) continue
    delete o.queueRelevance
    delete o.autoSteerRelevance
    dropped++
  }
  if (dropped > 0) stlog.info(`dropped ${dropped} retired queue-automation setting(s) (FR-17d)`)
  return dropped > 0
}

function dropRetiredLensState(data: StoreShape): boolean {
  let dropped = false
  for (const session of data.sessions) {
    const legacy = session as Session & { lensPrefs?: unknown }
    if (legacy.lensPrefs === undefined) continue
    delete legacy.lensPrefs
    dropped = true
  }
  return dropped
}
