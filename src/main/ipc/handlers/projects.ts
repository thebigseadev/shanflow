// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { dialog } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Project } from '@shared/protocol'
import { playgroundPath } from '@shared/playground'
import { logger } from '../../platform/logger'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { mainT } from '../../i18n/main-translator'
import type { HistorySync } from '../../session/history-sync'

const plog = logger('projects')

export async function removeProjects(ctx: HandlerContext, projectIds: readonly string[]): Promise<void> {
  ctx.schedules.removeForProjects([...projectIds])
  const ids = new Set(projectIds)
  const running = ctx.manager.listSessions().filter((s) => ids.has(s.projectId) && ctx.manager.engine.isRunning(s.id))
  const stops = await Promise.allSettled(running.map((s) => ctx.manager.engine.interrupt(s.id)))
  for (const r of stops) if (r.status === 'rejected') plog.warn(`interrupt before removal failed: ${r.reason}`)
  for (const projectId of projectIds) {
    for (const run of ctx.smartRuns.list(projectId)) {
      void ctx.smartRuns
        .delete(run.id)
        .catch((e) => plog.warn(`smartRuns.delete(${run.id}) failed: ${e}`))
    }
    void ctx.localHistory
      .discard(projectId)
      .catch((e) => plog.warn(`localHistory.discard(${projectId}) failed: ${e}`))
    ctx.manager.projectAdmin.removeProject(projectId)
    ctx.toolWindows.closeForProject(projectId)
  }
}

const isFolder = (path: string): Promise<boolean> =>
  stat(path).then(
    (st) => st.isDirectory(),
    () => false
  )

async function chooseFolder(ctx: HandlerContext): Promise<string | null> {
  const result = await dialog.showOpenDialog(ctx.getMainWindow()!, {
    properties: ['openDirectory', 'createDirectory'],
    title: mainT().t('main.dialog.addProjectFolder.title')
  })
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

function listProject(ctx: HandlerContext, path: string): Project {
  const project = ctx.manager.projectAdmin.addProject(path)
  ctx.manager.mcp.primeApproval(project.id)
  ctx.reconcileLocalHistory()
  return project
}

export async function ensurePlayground(ctx: HandlerContext): Promise<Project> {
  const path = playgroundPath(homedir(), process.platform)
  await mkdir(path, { recursive: true })
  const project = listProject(ctx, path)
  if (!existsSync(join(path, '.git'))) {
    const err = await ctx.manager.worktrees.initGitForProject(project.id)
    if (err?.includes('ENOENT')) plog.info(`playground not git-inited, git is missing: ${err}`)
    else if (err) plog.warn(`playground git init failed: ${err}`)
  }
  return project
}

export function projectHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'listProjects'
  | 'addProject'
  | 'ensurePlayground'
  | 'isFolderEmpty'
  | 'renameProject'
  | 'removeProject'
  | 'listProjectLinks'
  | 'setProjectLinks'
  | 'checkHistorySync'
  | 'scanHistory'
  | 'applyHistorySync'
  | 'getHistorySyncMode'
  | 'setHistorySyncMode'
> {
  const history = (): HistorySync => {
    const h = ctx.manager.projectAdmin.history
    if (!h) throw new Error('history sync is not available')
    return h
  }
  return {
    listProjects: () => ctx.manager.projectAdmin.listProjects(),
    listProjectLinks: () => ctx.projectLinkStore.listLinks(),
    setProjectLinks: (projectId, partnerIds) => ctx.projectLinkStore.setLinksFor(projectId, partnerIds),
    addProject: async (path?: string) => {
      const picked = path ? ((await isFolder(path)) ? path : null) : await chooseFolder(ctx)
      return picked ? listProject(ctx, picked) : null
    },
    ensurePlayground: () => ensurePlayground(ctx),
    isFolderEmpty: async (path: string) => (await readdir(path).catch(() => [])).every((n) => n.startsWith('.')),
    renameProject: (projectId: string, name: string) => ctx.manager.projectAdmin.renameProject(projectId, name),
    removeProject: (projectId: string) => removeProjects(ctx, [projectId]),
    checkHistorySync: () => history().check(),
    scanHistory: () => history().scan(),
    applyHistorySync: (paths, mode, skipped) => history().apply(paths, mode, skipped),
    getHistorySyncMode: () => history().mode(),
    setHistorySyncMode: (mode) => history().setMode(mode)
  }
}
