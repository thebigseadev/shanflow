// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AgentSummary, ConfigEntry, ConfigOrigin } from '@shared/protocol'
import type { FolderTrusted } from '../../ports'
import type { RpcConnection } from '../server/rpc'
import type { ConfigLayer } from '../server/protocol/v2/ConfigLayer'

const BUILT_IN: AgentSummary[] = [
  { name: 'explorer', description: 'Use `explorer` for specific codebase questions.' },
  { name: 'worker', description: 'Use for execution and production work.' }
]

type Entry = { description?: unknown }

type Role = AgentSummary & Pick<ConfigEntry, 'origin' | 'file'>

const originOf = (layer: ConfigLayer): ConfigOrigin => (layer.name.type === 'user' ? 'user' : layer.name.type === 'project' ? 'project' : 'managed')

function configFile(layer: ConfigLayer): string {
  if (layer.name.type === 'project') return join(layer.name.dotCodexFolder, 'config.toml')
  return 'file' in layer.name ? layer.name.file : ''
}

function configRoles(layer: ConfigLayer): Role[] {
  const agents = (layer.config as { agents?: Record<string, unknown> } | null)?.agents ?? {}
  return Object.entries(agents).flatMap(([name, entry]) => {
    const description = typeof entry === 'object' && entry !== null ? (entry as Entry).description : undefined
    return typeof description === 'string' ? [{ name, description: firstLine(description), origin: originOf(layer), file: configFile(layer) }] : []
  })
}

function folderOf(layer: ConfigLayer): string | undefined {
  if (layer.name.type === 'user') return dirname(layer.name.file)
  return layer.name.type === 'project' ? layer.name.dotCodexFolder : undefined
}

function roleFiles(folder: string, origin: ConfigOrigin): Role[] {
  let files: string[]
  try {
    files = readdirSync(join(folder, 'agents')).filter((f) => f.endsWith('.toml'))
  } catch {
    return []
  }
  return files.flatMap((file) => {
    const toml = topLevel(readFileSync(join(folder, 'agents', file), 'utf8'))
    const name = field(toml, 'name')
    const description = field(toml, 'description')
    return name && description ? [{ name, description: firstLine(description), origin, file: join(folder, 'agents', file) }] : []
  })
}

const topLevel = (toml: string): string => toml.split(/^\s*\[/m)[0] ?? ''
const firstLine = (text: string): string => text.trim().split('\n')[0]?.trim() ?? ''

function field(toml: string, key: string): string | undefined {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*(?:"""([\\s\\S]*?)"""|'''([\\s\\S]*?)'''|"((?:[^"\\\\\\n]|\\\\.)*)"|'([^'\\n]*)')`, 'm').exec(toml)
  const basic = m?.[3]?.replace(/\\(.)/g, '$1')
  return (m?.[1] ?? m?.[2] ?? basic ?? m?.[4])?.trim() || undefined
}

export class CodexAgentRoles {
  public constructor(
    private readonly rpc: () => Promise<RpcConnection>,
    private readonly folderTrusted: FolderTrusted
  ) {}

  public async list(cwd: string): Promise<AgentSummary[]> {
    const seen = new Set<string>()
    const unique = (await this.custom(cwd))
      .filter((r) => !seen.has(r.name) && !!seen.add(r.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ name, description }) => ({ name, description }))
    return [...unique, ...BUILT_IN.filter((r) => !seen.has(r.name))]
  }

  public async custom(cwd: string): Promise<Role[]> {
    const { layers } = await (await this.rpc()).request('config/read', { cwd, includeLayers: true })
    const trusted = this.folderTrusted(cwd)
    return (layers ?? []).flatMap((layer) => {
      if (layer.disabledReason && !(trusted && layer.name.type === 'project')) return []
      const folder = folderOf(layer)
      return [...configRoles(layer), ...(folder ? roleFiles(folder, originOf(layer)) : [])]
    })
  }
}
