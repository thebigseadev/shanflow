// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClaudeTerminalRun, PtyCommand } from '../ports'
import { resolveClaudeBinary } from './env'

function argsOf(run: ClaudeTerminalRun): string[] {
  if (run === 'sign-in') return ['auth', 'login']
  if (run === 'claude') return []
  const { mcp, name, approved } = run
  return [...(approved ? ['--settings', JSON.stringify({ enabledMcpjsonServers: [name] })] : []), 'mcp', mcp, '--', name]
}

export const claudeCommand = (run: ClaudeTerminalRun): PtyCommand => ({ file: resolveClaudeBinary(), args: argsOf(run) })

const SIGN_IN_PAGE = /^https:\/\/(claude\.com\/cai|claude\.ai|platform\.claude\.com)\/oauth\/authorize\?/

export const isClaudeSignInPage = (url: string): boolean => SIGN_IN_PAGE.test(url)
