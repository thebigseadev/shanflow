// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ConfigHook, ConfigOrigin, ConfigScope, HooksAndCommands } from '@shared/protocol'
import type { FolderTrusted } from '../../ports'
import type { EngineHooks } from '../../ports/engine-hooks'
import type { RpcConnection } from '../server/rpc'
import type { HookMetadata } from '../server/protocol/v2/HookMetadata'
import { CodexAgentRoles } from './agent-roles'

const HELD: ReadonlySet<string> = new Set(['untrusted', 'modified'])

const ORDER: Record<ConfigOrigin, number> = { project: 0, local: 1, user: 2, plugin: 3, managed: 4 }

function originOf(h: HookMetadata): ConfigOrigin {
  if (h.isManaged || h.trustStatus === 'managed') return 'managed'
  if (h.source === 'plugin') return 'plugin'
  if (h.source === 'project') return 'project'
  return h.source === 'user' || h.source === 'sessionFlags' || h.source === 'unknown' ? 'user' : 'managed'
}

const commandOf = (h: HookMetadata): string => (h.handlerType === 'command' ? h.command : h.handlerType === 'mcpTool' ? `${h.server} · ${h.tool}` : '')

function rowOf(h: HookMetadata): ConfigHook {
  const plugin = h.pluginId?.split('@')[0]
  return {
    event: h.eventName.charAt(0).toUpperCase() + h.eventName.slice(1),
    matcher: h.matcher ?? '',
    command: commandOf(h),
    origin: originOf(h),
    file: h.sourcePath,
    ...(plugin ? { plugin } : {}),
    ...(h.enabled ? {} : { off: true as const }),
    ...(plugin && HELD.has(h.trustStatus) ? { untrusted: true as const } : {})
  }
}

const byOrigin = <T extends { origin: ConfigOrigin }>(a: T, b: T): number => ORDER[a.origin] - ORDER[b.origin]

export class CodexHooks implements EngineHooks {
  private readonly roles: CodexAgentRoles

  public constructor(private readonly rpc: () => Promise<RpcConnection>, folderTrusted: FolderTrusted) {
    this.roles = new CodexAgentRoles(rpc, folderTrusted)
  }

  public async list(cwd: string, scope: ConfigScope): Promise<HooksAndCommands> {
    const [{ data }, roles] = await Promise.all([(await this.rpc()).request('hooks/list', { cwds: [cwd] }), this.roles.custom(cwd)])
    const here = (r: { origin: ConfigOrigin }): boolean => scope === 'project' || r.origin !== 'project'
    const hooks = data.flatMap((e) => [...e.hooks].sort((a, b) => Number(a.displayOrder - b.displayOrder)))
    return {
      hooks: hooks.map(rowOf).filter(here).sort(byOrigin),
      commands: [],
      agents: roles.filter(here).sort(byOrigin)
    }
  }
}
