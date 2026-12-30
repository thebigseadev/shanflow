// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AgentEvent } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { FolderTrusted } from '../ports'
import { errorCode, errorText } from './errors'
import { trustConfig, trustRoots } from './options'
import type { ConfigLayer } from './server/protocol/v2/ConfigLayer'
import type { RpcConnection } from './server/rpc'

export type TrustLevel = 'trusted' | 'untrusted'

const READ_TIMEOUT_MS = 5_000
const log = logger('codex/project-trust')

const warned = new WeakSet<RpcConnection>()

const PLAIN_KEYS: ReadonlySet<string> = new Set([
  'agents',
  'compact_prompt',
  'developer_instructions',
  'hooks',
  'model',
  'model_auto_compact_token_limit',
  'model_context_window',
  'model_reasoning_effort',
  'model_reasoning_summary',
  'model_verbosity',
  'personality',
  'project_doc_fallback_filenames',
  'project_doc_max_bytes',
  'review_model',
  'service_tier',
  'tool_output_token_limit',
  'web_search'
])

type ProjectLayer = ConfigLayer & { name: { type: 'project'; dotCodexFolder: string } }
const isProject = (layer: ConfigLayer): layer is ProjectLayer => layer.name.type === 'project'

const keysOf = ({ config }: ConfigLayer): string[] => (typeof config === 'object' && config !== null ? Object.keys(config) : [])
const canAct = (layer: ProjectLayer): boolean => keysOf(layer).some((key) => !PLAIN_KEYS.has(key)) || existsSync(join(layer.name.dotCodexFolder, 'rules'))

const carriesSettings = (folder: string): boolean => ['config.toml', 'rules'].some((name) => existsSync(join(folder, '.codex', name)))

function foldersOf(cwd: string): string[] {
  const roots = trustRoots(cwd)
  const folders = [...roots]
  for (let dir = cwd; !roots.includes(dir) && dirname(dir) !== dir; dir = dirname(dir)) folders.push(dir)
  return folders
}

export function projectTrust(cwd: string, layers: ConfigLayer[] | undefined, userTrustCounts: boolean): TrustLevel {
  if (layers === undefined) return foldersOf(cwd).some(carriesSettings) ? 'untrusted' : 'trusted'
  const acting = layers.filter(isProject).filter(canAct)
  return acting.every((layer) => userTrustCounts && !layer.disabledReason) ? 'trusted' : 'untrusted'
}

export const projectSettingsOff = (sessionId: string): AgentEvent => ({
  type: 'note.added',
  sessionId,
  note: { kind: 'project-settings-off', id: `codex-project-${randomUUID()}` }
})

export async function configLayers(rpc: RpcConnection, cwd: string): Promise<ConfigLayer[] | undefined> {
  try {
    return (await rpc.request('config/read', { cwd, includeLayers: true }, { timeoutMs: READ_TIMEOUT_MS })).layers ?? []
  } catch (err) {
    if (!warned.has(rpc)) log.warn(`config/read failed (${errorCode(err)}), so a project's own Codex settings stay off`, errorText(err))
    warned.add(rpc)
    return undefined
  }
}

export const helperTrust = async (rpc: RpcConnection, cwd: string): Promise<TrustLevel> => projectTrust(cwd, await configLayers(rpc, cwd), false)

export async function reopenConfig(rpc: RpcConnection, threadId: string, folderTrusted: FolderTrusted): Promise<{ config: ReturnType<typeof trustConfig> }> {
  const { cwd } = (await rpc.request('thread/read', { threadId })).thread
  return { config: trustConfig(cwd, folderTrusted(cwd) ? 'trusted' : await helperTrust(rpc, cwd)) }
}
