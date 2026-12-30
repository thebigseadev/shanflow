// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { OpenTerminalResult } from '@shared/protocol'
import type { ClaudeTerminalRun } from '../../ports'
import { terminalHome, type TerminalHome } from '../../terminal/terminal-home'
import type { HandlerContext, HandlersFor } from '../handler-context'

function open(ctx: HandlerContext, home: TerminalHome | undefined, sessionId: string, run: ClaudeTerminalRun): OpenTerminalResult {
  if (!home) return { unavailable: true, reason: 'session-not-found' }
  return ctx.terminalManager.runListed(home, sessionId, ctx.claudeSignIn.terminalCommand(run), 'claude')
}

async function approvedByUser(ctx: HandlerContext, projectId: string, name: string): Promise<boolean> {
  const servers = await ctx.manager.mcp.listMcpServerConfigs(projectId)
  return servers.some((s) => s.scope === 'project' && s.name === name && s.approval?.state === 'approved')
}

export function claudeTerminalHandlers(ctx: HandlerContext): HandlersFor<'openClaudeTerminal' | 'openClaudeMcpTerminal'> {
  return {
    openClaudeTerminal: async (sessionId) => open(ctx, terminalHome(ctx.sessionStore, sessionId), sessionId, 'claude'),
    openClaudeMcpTerminal: async (projectId, name, verb) => {
      const project = ctx.projectStore.getProject(projectId)
      const run = { mcp: verb, name, approved: await approvedByUser(ctx, projectId, name) }
      return open(ctx, project && { projectId, cwd: project.path }, '', run)
    }
  }
}
