// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdirSync, type Dirent } from 'node:fs'
import { join } from 'node:path'
import { checkoutRoots, realpathOr } from '../platform/checkout-roots'
import { leadsAway } from '../platform/other-computer'

const IN_CLAUDE = ['CLAUDE.md', 'settings.json', 'settings.local.json', 'skills', 'commands', 'agents', 'rules', 'output-styles', 'workflows']
const READ_AT_START = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', '.mcp.json', ...IN_CLAUDE.map((name) => join('.claude', name))]

function entriesIn(folder: string): Dirent[] {
  try {
    return readdirSync(folder, { withFileTypes: true })
  } catch {
    return []
  }
}

function reachesAway(path: string, seen: Set<string>): boolean {
  if (leadsAway(path)) return true
  const real = realpathOr(path)
  if (seen.has(real)) return false
  seen.add(real)
  const inside = entriesIn(real).filter((e) => e.isSymbolicLink() || (e.isDirectory() && e.name !== 'node_modules'))
  return inside.some((e) => reachesAway(join(real, e.name), seen))
}

export function startLeadsAway(cwd: string): boolean {
  if (process.platform !== 'win32') return false
  const seen = new Set<string>()
  return [realpathOr(cwd), ...checkoutRoots(cwd)].some((dir) => READ_AT_START.some((name) => reachesAway(join(dir, name), seen)))
}
