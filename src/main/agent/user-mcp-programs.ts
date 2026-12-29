// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Options, Settings } from '@anthropic-ai/claude-agent-sdk'
import { realpathOr } from '../platform/checkout-roots'
import { listMcpServers, storedMcpEntry } from '../project/project-config'

type Servers = NonNullable<Options['mcpServers']>

export function userMcpPrograms(cwd: string, { disabledMcpjsonServers: refused = [] }: Settings = {}): Servers {
  const dir = realpathOr(cwd)
  const servers = listMcpServers(dir)
  const closer = new Set(servers.filter((s) => s.scope === 'local' || (s.scope === 'project' && !refused.includes(s.name))).map((s) => s.name))
  const programs = servers.filter((s) => s.scope === 'user' && s.type === 'stdio' && !closer.has(s.name))
  return Object.fromEntries(programs.map(({ name }) => [name, storedMcpEntry(dir, 'user', name)])) as Servers
}
