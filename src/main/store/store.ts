// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  DEFAULT_WORKSPACE_ID,
  type ExternalEngine,
  type Group,
  type PlanUsageSample,
  type Project,
  type ProjectLink,
  type Session,
  type Workspace,
  type WorkspaceTabs
} from '@shared/protocol'
import type { CachedPlanUsage } from '../ports/plan-usage-cache-store'
import { SettingsStore } from './settings-store'
import { SessionsStore } from './sessions'
import { ProjectsStore } from './projects'
import { ProjectLinksStore } from './project-links'
import { WorkspacesStore } from './workspaces'
import { GroupsStore } from './groups'
import { PoliciesStore, type PermissionPolicy } from './policies'
import { BrowserSitesStore, type BrowserSiteGrant } from './browser-sites-store'
import { WorktreesMetaStore, type PersistedWorktree } from './worktrees-meta'
import { PlanUsageCacheStore } from './plan-usage-cache'
import { EngineLimitHistoryStore } from './engine-limit-history-store'
import { NearLimitLedgerStore } from './near-limit-ledger'
import { GuidedCodexThreadsStore } from './guided-codex-threads'
import type { NearLimitWarned } from '../ports/near-limit-ledger'

export type { PermissionPolicy } from './policies'
export type { PersistedWorktree } from './worktrees-meta'

export interface StoredRows {
  projects: Project
  sessions: Session
  groups: Group
  workspaces: Workspace
  projectLinks: ProjectLink
  permissionPolicies: PermissionPolicy
  browserSiteGrants: BrowserSiteGrant
  hiddenAgentSessionIds: string
  worktrees: PersistedWorktree
}

export type CollectionName = keyof StoredRows
export type StoredCollections = { [Name in CollectionName]: Array<StoredRows[Name]> }

export interface StoredValues {
  workspaceTabs: WorkspaceTabs
  settings: Record<string, unknown>
  lastPlanUsage?: CachedPlanUsage
  planUsageHistory?: PlanUsageSample[]
  engineLimitHistory?: Partial<Record<ExternalEngine, PlanUsageSample[]>>
  nearLimitWarned?: NearLimitWarned[]
  guidedCodexThreads?: string[]
}

export type ValueName = keyof StoredValues

export interface StoreShape extends StoredCollections, StoredValues {}

export interface Persistence {
  readonly data: StoreShape
  save(collection: CollectionName, ...keys: string[]): void
  saveValue(name: ValueName): void
  withBatch<T>(fn: () => T): T
}

export const emptyStore = (): StoreShape => ({
  projects: [],
  sessions: [],
  groups: [],
  workspaces: [],
  workspaceTabs: { openIds: [DEFAULT_WORKSPACE_ID], activeId: DEFAULT_WORKSPACE_ID },
  projectLinks: [],
  permissionPolicies: [],
  browserSiteGrants: [],
  hiddenAgentSessionIds: [],
  settings: {},
  worktrees: []
})

export interface Stores {
  settings: SettingsStore
  sessions: SessionsStore
  projects: ProjectsStore
  projectLinks: ProjectLinksStore
  workspaces: WorkspacesStore
  groups: GroupsStore
  policies: PoliciesStore
  browserSites: BrowserSitesStore
  worktreesMeta: WorktreesMetaStore
  planUsageCache: PlanUsageCacheStore
  engineLimitHistory: EngineLimitHistoryStore
  nearLimitLedger: NearLimitLedgerStore
  guidedCodexThreads: GuidedCodexThreadsStore
}

export function createStores(persist: Persistence): Stores {
  const settings = new SettingsStore(persist)
  const sessions = new SessionsStore(persist, (id) => settings.dropEphemeralEffort(id), () => settings.getSettings())
  sessions.stampUnstamped()
  return {
    settings,
    sessions,
    projects: new ProjectsStore(persist),
    projectLinks: new ProjectLinksStore(persist),
    workspaces: new WorkspacesStore(persist),
    groups: new GroupsStore(persist),
    policies: new PoliciesStore(persist),
    browserSites: new BrowserSitesStore(persist),
    worktreesMeta: new WorktreesMetaStore(persist),
    planUsageCache: new PlanUsageCacheStore(persist),
    engineLimitHistory: new EngineLimitHistoryStore(persist),
    nearLimitLedger: new NearLimitLedgerStore(persist),
    guidedCodexThreads: new GuidedCodexThreadsStore(persist)
  }
}
