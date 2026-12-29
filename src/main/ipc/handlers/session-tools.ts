// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { writeFile } from 'fs/promises'
import { join } from 'path'
import { app, dialog } from 'electron'
import { ENGINE_NAME, sessionEngine } from '@shared/codex'
import { historyMarkdown } from '../../history/history-markdown'
import { resolveDirInput, withDir, withoutDir } from '../../session/session-dirs'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { mainT } from '../../i18n/main-translator'

const safeName = (title: string): string => title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'session'

export function sessionToolHandlers(
  ctx: HandlerContext
): HandlersFor<'addSessionDir' | 'removeSessionDir' | 'pickFolder' | 'askNewSessionFolder' | 'exportSession' | 'listOutputStyles' | 'readSkillDoctor'> {
  const setDirs = (sessionId: string, dirs: string[]): string[] => {
    const { extraDirs: _, ...session } = ctx.sessionStore.getSession(sessionId)!
    ctx.sessionStore.upsertSession(dirs.length ? { ...session, extraDirs: dirs } : session)
    return dirs
  }
  const pickDir = async (): Promise<string | null> => {
    const r = await dialog.showOpenDialog(ctx.getMainWindow()!, { properties: ['openDirectory'], title: mainT().t('main.dialog.addFolder.title') })
    return r.canceled || !r.filePaths[0] ? null : resolveDirInput(r.filePaths[0])
  }
  return {
    addSessionDir: async (sessionId: string, path?: string) => {
      const dir = (path ? resolveDirInput(path) : null) ?? (await pickDir())
      if (!dir) return null
      const { projectId, extraDirs } = ctx.sessionStore.getSession(sessionId)!
      const dirs = withDir(extraDirs, dir)
      const ask = extraDirs?.includes(dir) ? undefined : ctx.manager.projectAdmin.trust.addToSession(projectId, dir, () => void setDirs(sessionId, dirs))
      return ask ? { dirs, ask } : { dirs }
    },
    removeSessionDir: (sessionId: string, dir: string) =>
      setDirs(sessionId, withoutDir(ctx.sessionStore.getSession(sessionId)!.extraDirs, dir)),
    pickFolder: async () => {
      const dir = await pickDir()
      if (dir) ctx.manager.composerReads.folderPicked(dir)
      return dir
    },
    askNewSessionFolder: (dir: string) => ctx.manager.projectAdmin.trust.addToNewSession(dir) ?? null,
    exportSession: async (sessionId: string) => {
      const session = ctx.sessionStore.getSession(sessionId)
      if (!session) return null
      const page = await ctx.manager.reads.getHistory(sessionId, { all: true })
      const r = await dialog.showSaveDialog(ctx.getMainWindow()!, {
        defaultPath: join(app.getPath('documents'), `${safeName(session.title)}.md`),
        filters: [{ name: 'Markdown', extensions: ['md'] }]
      })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, historyMarkdown(session.title, ENGINE_NAME[sessionEngine(session)], page))
      return r.filePath
    },
    listOutputStyles: (sessionId: string) => ctx.manager.composerReads.listOutputStyles(sessionId),
    readSkillDoctor: (sessionId: string | null) => ctx.manager.composerReads.readSkillDoctor(sessionId)
  }
}
