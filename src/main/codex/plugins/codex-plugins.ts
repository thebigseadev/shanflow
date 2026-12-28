// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PluginCatalog, PluginInstalled, PluginOffer, PluginRoster, PluginView } from '@shared/protocol'
import type { EnginePlugins } from '../../ports'
import type { RpcConnection } from '../server/rpc'
import type { HookMetadata } from '../server/protocol/v2/HookMetadata'
import type { PluginMarketplaceEntry } from '../server/protocol/v2/PluginMarketplaceEntry'
import type { PluginSummary } from '../server/protocol/v2/PluginSummary'
import type { CodexAppsState } from '../mcp/apps'
import { failedMarketplace, hookTrustByPlugin, marketplaceOf, offered, offerOf, partsOf, pluginView, sourceOf } from './plugin-view'

const ID_SEGMENT = /^[A-Za-z0-9_@-]+$/
const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e))

function enabledKeyPath(id: string): string {
  if (!ID_SEGMENT.test(id)) throw new Error(`refusing a config write for the plugin id ${JSON.stringify(id)}`)
  return `plugins.${id}.enabled`
}

export async function pluginsOn(rpc: RpcConnection, cwd: string): Promise<number> {
  const { marketplaces } = await rpc.request('plugin/installed', { cwds: [cwd] })
  return marketplaces.reduce((n, m) => n + m.plugins.filter((p) => p.enabled).length, 0)
}

const NAMES_TIMEOUT_MS = 5_000

export async function pluginMcpOff(rpc: RpcConnection, cwd: string): Promise<Record<string, boolean>> {
  const timeout = { timeoutMs: NAMES_TIMEOUT_MS }
  try {
    const { marketplaces } = await rpc.request('plugin/installed', { cwds: [cwd] }, timeout)
    const on = marketplaces.flatMap((m) => m.plugins.filter((p) => p.enabled).map((p) => ({ id: p.id, source: sourceOf(m, p) })))
    const keys = await Promise.all(
      on.map(async ({ id, source }) => {
        const { mcpServers } = (await rpc.request('plugin/read', source, timeout)).plugin
        if (mcpServers.some((name) => `${id}${name}`.includes('.'))) throw new Error('no config key reaches a name with a dot')
        return mcpServers.map((name) => `plugins.${id}.mcp_servers.${name}.enabled`)
      })
    )
    return Object.fromEntries(keys.flat().map((key) => [key, false]))
  } catch {
    return { 'features.plugins': false }
  }
}

interface Located {
  entry: PluginMarketplaceEntry
  summary: PluginSummary
}

export class CodexPlugins implements EnginePlugins {
  public constructor(
    private readonly rpc: () => Promise<RpcConnection>,
    private readonly apps: () => CodexAppsState | undefined = () => undefined
  ) {}

  public async roster(cwd: string): Promise<PluginRoster> {
    const rpc = await this.rpc()
    const [installed, hooks] = await Promise.all([rpc.request('plugin/installed', { cwds: [cwd] }), this.hooks(rpc, cwd)])
    const trust = hookTrustByPlugin(hooks)
    const matchers = new Map(hooks.flatMap((h) => (h.matcher ? [[h.key, h.matcher] as const] : [])))
    const marketplaces = await Promise.all(
      installed.marketplaces.map(async (m) =>
        marketplaceOf(m, await Promise.all(m.plugins.map(async (p) => ({ ...(await this.view(rpc, m, p, matchers)), ...this.trusted(trust, p.id) }))))
      )
    )
    return { engine: 'codex', marketplaces: [...marketplaces, ...installed.marketplaceLoadErrors.map(failedMarketplace<PluginView>)], capabilities: { hookTrust: true } }
  }

  public async catalog(cwd: string): Promise<PluginCatalog> {
    const rpc = await this.rpc()
    const listed = await rpc.request('plugin/list', { cwds: [cwd], marketplaceKinds: ['local'] })
    const marketplaces = await Promise.all(
      listed.marketplaces.map(async (m) =>
        marketplaceOf(m, await Promise.all(m.plugins.filter(offered).map(async (p) => ({ ...offerOf(m, p), ...(await this.offerParts(rpc, m, p)) }))))
      )
    )
    return { engine: 'codex', marketplaces: [...marketplaces, ...listed.marketplaceLoadErrors.map(failedMarketplace<never>)] }
  }

  public async setEnabled(_cwd: string, id: string, enabled: boolean): Promise<void> {
    const keyPath = enabledKeyPath(id)
    await (await this.rpc()).request('config/value/write', { keyPath, value: enabled, mergeStrategy: 'upsert', filePath: null, expectedVersion: null })
  }

  public async install(cwd: string, id: string): Promise<PluginInstalled> {
    const rpc = await this.rpc()
    const { entry, summary } = await this.locate(rpc, cwd, id)
    const { appsNeedingAuth } = await rpc.request('plugin/install', sourceOf(entry, summary))
    await this.trust(rpc, cwd, id)
    return { signIns: appsNeedingAuth.map((app) => ({ kind: 'apps', name: app.name, ...(app.installUrl ? { signInUrl: app.installUrl } : {}) })) }
  }

  public async uninstall(_cwd: string, id: string): Promise<void> {
    await (await this.rpc()).request('plugin/uninstall', { pluginId: id })
  }

  public async trustHooks(cwd: string, id: string): Promise<void> {
    await this.trust(await this.rpc(), cwd, id)
  }

  private async trust(rpc: RpcConnection, cwd: string, id: string): Promise<void> {
    const held = (await this.hooks(rpc, cwd)).filter((h) => h.pluginId === id && (h.trustStatus === 'untrusted' || h.trustStatus === 'modified'))
    if (held.length === 0) return
    const value = Object.fromEntries(held.map((h) => [h.key, { trusted_hash: h.currentHash }]))
    await rpc.request('config/value/write', { keyPath: 'hooks.state', value, mergeStrategy: 'upsert', filePath: null, expectedVersion: null })
  }

  private async hooks(rpc: RpcConnection, cwd: string): Promise<HookMetadata[]> {
    const { data } = await rpc.request('hooks/list', { cwds: [cwd] })
    return data.flatMap((entry) => entry.hooks)
  }

  private trusted(trust: Map<string, PluginView['hooks']>, id: string): Pick<PluginView, 'hooks'> {
    const state = trust.get(id)
    return state ? { hooks: state } : {}
  }

  private async view(rpc: RpcConnection, m: PluginMarketplaceEntry, p: PluginSummary, matchers: ReadonlyMap<string, string>): Promise<PluginView> {
    try {
      const { plugin } = await rpc.request('plugin/read', sourceOf(m, p))
      return pluginView(m, p, { parts: partsOf(plugin, matchers, this.apps()), ...(plugin.description ? { description: plugin.description } : {}) })
    } catch (e) {
      return pluginView(m, p, { failure: describe(e) })
    }
  }

  private async offerParts(rpc: RpcConnection, m: PluginMarketplaceEntry, p: PluginSummary): Promise<Pick<PluginOffer, 'parts'>> {
    if (p.installed) return {}
    const view = await this.view(rpc, m, p, new Map())
    return view.failure ? {} : { parts: view.parts }
  }

  private async locate(rpc: RpcConnection, cwd: string, id: string): Promise<Located> {
    const { marketplaces } = await rpc.request('plugin/list', { cwds: [cwd] })
    for (const entry of marketplaces) {
      const summary = entry.plugins.find((p) => p.id === id)
      if (summary) return { entry, summary }
    }
    throw new Error(`Codex lists no plugin ${id}`)
  }
}
