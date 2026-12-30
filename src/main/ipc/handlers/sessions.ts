// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { clipboard, nativeImage } from 'electron'
import type { AgentEngine, ContextFilters, IsolationSetup, OptionOverrides, SessionSetup, UsageFilters } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { nearLimitRoster } from '../../session/plan/near-limit-roster'

const createSession = (ctx: HandlerContext) => async (projectId: string, title?: string, isolation?: IsolationSetup, setup?: SessionSetup) => {
  if (setup?.extraDirs) ctx.manager.projectAdmin.trust.startWith(projectId, setup.extraDirs)
  return ctx.manager.createSession(projectId, title, isolation, setup)
}

const warmNewThread = (ctx: HandlerContext) => (projectId: string, setup: SessionSetup): void => {
  if (!ctx.preWarmEnabled || (setup.extraDirs && !ctx.manager.projectAdmin.trust.hasYes(setup.extraDirs))) return
  ctx.manager.engine.newThreads.warm(projectId, setup)
}

export function sessionHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'listSessions'
  | 'listRunning'
  | 'createSession'
  | 'resumeSession'
  | 'forkSession'
  | 'rewindSession'
  | 'previewRewindFiles'
  | 'warmNewSession'
  | 'warmSession'
  | 'warmNewThread'
  | 'getHistory'
  | 'getSubAgentRuns'
  | 'getSubAgentMeta'
  | 'getWorkflowAgentHistory'
  | 'getSubAgentEffort'
  | 'getUsage'
  | 'getSupportedModels'
  | 'recheckClaudeModels'
  | 'repairSession'
  | 'getPlanUsage'
  | 'getSavedPlanUsage'
  | 'getPlanUsageHistory'
  | 'getNearLimitWarnings'
  | 'answerNearLimit'
  | 'getNearLimitSessions'
  | 'getContextStats'
  | 'getUsageStats'
  | 'getCachedUsageStats'
  | 'readImageFile'
  | 'fullImage'
  | 'copyImage'
  | 'renameSession'
  | 'archiveSession'
  | 'unarchiveSession'
  | 'listArchivedSessions'
  | 'deleteSessions'
  | 'moveSession'
> {
  return {
    listSessions: (open?: string) => ctx.manager.listSessions(open),
    listRunning: () => ctx.manager.listRunning(),
    createSession: createSession(ctx),
    resumeSession: (sessionId: string) => {
      const session = ctx.manager.resumeSession(sessionId)
      if (ctx.preWarmEnabled) ctx.manager.engine.preWarm(sessionId)
      return session
    },
    forkSession: (sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine) =>
      ctx.manager.forkSession(sessionId, promptCheckpointUuid, engine),
    rewindSession: (sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean) =>
      ctx.manager.rewindSession(sessionId, promptCheckpointUuid, restoreFiles),
    previewRewindFiles: (sessionId: string, promptCheckpointUuid: string) =>
      ctx.manager.previewRewindFiles(sessionId, promptCheckpointUuid),
    warmNewSession: (projectId: string, options?: OptionOverrides) => {
      if (ctx.preWarmEnabled) ctx.manager.engine.preWarmNew(projectId, options)
    },
    warmSession: (sessionId: string) => {
      if (ctx.preWarmEnabled) ctx.manager.warmSession(sessionId)
    },
    warmNewThread: warmNewThread(ctx),
    getHistory: async (sessionId: string, opts?: { all?: boolean; tail?: boolean }) =>
      ctx.toolImages.page(ctx.extBrowsers.page(sessionId, await ctx.manager.reads.getHistory(sessionId, opts))),
    getSubAgentRuns: async (sessionId: string) => {
      const runs = Object.entries(await ctx.manager.reads.getSubAgentRuns(sessionId))
      return Object.fromEntries(await Promise.all(runs.map(async ([id, items]) => [id, await ctx.toolImages.items(items)] as const)))
    },
    getSubAgentMeta: (sessionId: string) => ctx.manager.reads.getSubAgentMeta(sessionId),
    getWorkflowAgentHistory: (sessionId: string, agentId: string) =>
      ctx.manager.reads.getWorkflowAgentHistory(sessionId, agentId),
    getSubAgentEffort: (sessionId: string, agentId: string) => ctx.manager.reads.getSubAgentEffort(sessionId, agentId),
    getUsage: (sessionId: string) => ctx.manager.reads.getUsage(sessionId),
    getSupportedModels: () => ctx.supportedModels(),
    recheckClaudeModels: (only?: 'outdated') => ctx.recheckClaudeModels(only),
    repairSession: (sessionId: string) => ctx.manager.reads.repairSession(sessionId),
    getPlanUsage: () => ctx.manager.planUsageReader.read(),
    getSavedPlanUsage: async () => ctx.manager.planUsageReader.saved(),
    getPlanUsageHistory: () => ctx.manager.planUsageReader.history(),
    getNearLimitWarnings: () => ctx.nearLimit.standing(),
    answerNearLimit: (windowIds: string[]) => ctx.nearLimit.answer(windowIds),
    getNearLimitSessions: () => nearLimitRoster(ctx.manager.engine, ctx.manager.messages.queuedSessionIds()),
    getContextStats: (filters?: ContextFilters) => ctx.contextStats(filters),
    getUsageStats: (filters?: UsageFilters) => ctx.usageStats(filters),
    getCachedUsageStats: (filters?: UsageFilters) => ctx.cachedUsageStats(filters),
    readImageFile: (path: string) => ctx.readImageData(path),
    fullImage: (key: string) => ctx.toolImages.full(key),
    copyImage: (dataUrl: string) => {
      clipboard.writeImage(nativeImage.createFromDataURL(dataUrl))
    },
    renameSession: (sessionId: string, title: string) => ctx.manager.renameSession(sessionId, title),
    archiveSession: (sessionId: string) => ctx.manager.archiveSession(sessionId),
    unarchiveSession: (sessionId: string) => ctx.manager.unarchiveSession(sessionId),
    listArchivedSessions: () => ctx.manager.listArchivedSessions(),
    deleteSessions: (sessionIds: string[], withWorktrees: boolean) => ctx.manager.deleteSessions(sessionIds, withWorktrees),
    moveSession: (sessionId: string, targetProjectId: string) => ctx.manager.moveSession(sessionId, targetProjectId)
  }
}
