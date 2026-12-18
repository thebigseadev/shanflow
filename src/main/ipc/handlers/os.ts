// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile, spawn, type ExecFileOptions } from 'child_process'
import { stat } from 'fs/promises'
import { pathToFileURL } from 'node:url'
import { shell } from 'electron'
import { underAllowedRoot } from '../../allowed-root'
import { logger } from '../../platform/logger'
import { KeepAwake } from '../../platform/keep-awake'
import { runsWhenOpened } from '../../platform/runs-when-opened'
import type { HandlerContext, HandlersFor } from '../handler-context'
import type { NativeSessionInfo } from '@shared/protocol'
import { sessionEngine } from '@shared/engines'
import { externalEngine } from '../../ports'
import { resolveClaudeBinary } from '../../agent/env'
import { transcriptPath } from '../../transcript/location'
import { claudeNativeHome, resumeTerminalSpec, type NativeHome } from '../../session/native-home'

const rlog = logger('renderer')

export async function openUnlessRunnable(path: string, open: () => Promise<unknown>): Promise<void> {
  if (await runsWhenOpened(path)) shell.showItemInFolder(path)
  else await open()
}

interface TerminalExecSpec {
  cmd: string
  args: string[]
  options?: ExecFileOptions
}

function claudeBin(): string | undefined {
  try {
    return resolveClaudeBinary()
  } catch (err) {
    rlog.warn(`claude binary not found: ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }
}

export function terminalExecSpec(platform: NodeJS.Platform, path: string): TerminalExecSpec {
  if (platform === 'darwin') return { cmd: 'open', args: ['-a', 'Terminal', path] }
  if (platform === 'win32') {
    return { cmd: 'cmd', args: ['/c', 'start', '', 'cmd', '/K'], options: { cwd: path } }
  }
  return { cmd: 'x-terminal-emulator', args: [`--working-directory=${path}`] }
}

export function osHandlers(
  ctx: HandlerContext
): HandlersFor<
  'openInEditor' | 'showInFinder' | 'showInTerminal' | 'openInBrowser' | 'getAccount' | 'setKeepAwake' | 'nativeSession' | 'openNativeSession' | 'revealNativeSession'
> {
  const keepAwake = new KeepAwake()
  const native = (sessionId: string): { home: NativeHome; cwd: string; info: NativeSessionInfo } | null => {
    const s = ctx.sessionStore.getSession(sessionId)
    if (!s?.agentSessionId) return null
    const engine = sessionEngine(s)
    const cwd = s.worktree?.path ?? s.projectPath
    const home =
      engine === 'claude'
        ? claudeNativeHome(s.agentSessionId, (id) => transcriptPath(cwd, id), claudeBin())
        : (externalEngine(ctx, engine)?.nativeHome?.(s.agentSessionId) ?? {})
    return { home, cwd, info: { engine, canOpen: !!home.resume, canReveal: !!home.file } }
  }
  return {
    nativeSession: async (sessionId: string) => native(sessionId)?.info ?? null,
    openNativeSession: async (sessionId: string) => {
      const n = native(sessionId)
      const spec = n?.home.resume && resumeTerminalSpec(process.platform, n.cwd, n.home.resume)
      if (!n || !spec) return false
      // The terminal outlives this call: detach it and drop stdio, or the
      // window would inherit the pipes and keep the call waiting until closed.
      return await new Promise<boolean>((res) => {
        const child = spawn(spec.cmd, spec.args, { ...spec.options, detached: true, stdio: 'ignore', windowsHide: false })
        child.once('error', (err) => {
          rlog.warn(`openNativeSession failed (${spec.cmd}): ${err.message}`)
          res(false)
        })
        child.once('spawn', () => {
          child.unref()
          res(true)
        })
      })
    },
    revealNativeSession: async (sessionId: string) => {
      const file = native(sessionId)?.home.file
      if (!file) return false
      shell.showItemInFolder(file)
      return true
    },
    openInEditor: async (path: string) => {
      if (!underAllowedRoot(path, ctx.projectStore.listProjects().map((p) => p.path))) return
      await openUnlessRunnable(path, () => shell.openPath(path))
    },
    showInFinder: async (path: string) => {
      if (!underAllowedRoot(path, ctx.projectStore.listProjects().map((p) => p.path))) return
      const st = await stat(path).catch(() => null)
      if (st?.isFile()) shell.showItemInFolder(path)
      else await openUnlessRunnable(path, () => shell.openPath(path))
    },
    showInTerminal: async (path: string) => {
      if (!underAllowedRoot(path, ctx.projectStore.listProjects().map((p) => p.path))) return
      const { cmd, args, options } = terminalExecSpec(process.platform, path)
      await new Promise<void>((res) => {
        execFile(cmd, args, options ?? {}, (err) => {
          if (err) rlog.warn(`showInTerminal failed (${cmd}): ${err.message}`)
          res()
        })
      })
    },
    openInBrowser: async (path: string) => {
      if (!underAllowedRoot(path, ctx.projectStore.listProjects().map((p) => p.path))) return
      await openUnlessRunnable(path, () => shell.openExternal(pathToFileURL(path).href))
    },
    getAccount: () => ctx.detectAccount(),
    setKeepAwake: async (on: boolean) => keepAwake.set(on)
  }
}
