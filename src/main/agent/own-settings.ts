// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { resolveSettings, type HookCallback, type Options, type Query, type Settings } from '@anthropic-ai/claude-agent-sdk'
import type { AgentEvent, IgnoredSetting } from '@shared/protocol'
import { HELPERS, ownedParts, setsEnvOrHelper, settingsUntilTrusted, type HeldSettings, type OwnedSettings } from './shipped-settings'
import { folderTrusted } from './folder-trust'
import { checkoutRoots, realpathOr } from '../platform/checkout-roots'
import { logger } from '../platform/logger'
import { startLeadsAway } from './start-links'
import { userMcpPrograms } from './user-mcp-programs'
import { pointsToOtherComputer } from '../vcs/git-run'

const log = logger('agent/own-settings')

const REFRESH_AT = ['UserPromptSubmit', 'PostToolBatch', 'ConfigChange'] as const

type Helpers = Partial<Record<(typeof HELPERS)[number], string>>
type Env = Record<string, string | undefined>
interface Files extends OwnedSettings {
  ownLocal: Settings[]
}
type Layer = Helpers & { env?: Record<string, string> }
export type OnIgnored = (settings: IgnoredSetting[]) => void

const userFile = (): string => realpathOr(join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json'))

async function filesOf(cwd: string, root: string, counts: (settings: Settings) => boolean = () => true): Promise<Files> {
  const files: Files = { own: [], ownLocal: [], project: [] }
  const seen = new Set([userFile()])
  for (const dir of new Set([realpathOr(cwd), root])) {
    const { sources } = await resolveSettings({ cwd: dir, settingSources: ['project', 'local'] })
    for (const { source, settings, path } of sources) {
      if (!path || seen.has(realpathOr(path)) || (source === 'project' && dir !== realpathOr(cwd))) continue
      seen.add(realpathOr(path))
      if (!counts(settings)) continue
      const { own, project } = source === 'local' ? await ownedParts(dir, path, settings) : { own: [], project: [settings] }
      files.ownLocal.push(...own)
      files.project.push(...project)
    }
  }
  const { sources } = await resolveSettings({ cwd, settingSources: ['user'] })
  files.own.push(...files.ownLocal, ...sources.filter((s) => s.source === 'user').map((s) => s.settings))
  return files
}

export async function hasProjectSettings(cwd: string): Promise<boolean> {
  const waits = !folderTrusted(cwd) && (await filesOf(cwd, checkoutRoots(cwd)[0])).project.length > 0
  return waits || startLeadsAway(cwd) || pointsToOtherComputer(cwd)
}

function valueIn(env: Env, name: string): string | undefined {
  if (process.platform !== 'win32') return env[name]
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase())
  return key && env[key]
}

const firstOf = (envs: Env[], name: string): string => envs.map((e) => valueIn(e, name)).find((v) => v !== undefined) ?? ''

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).host || undefined
  } catch {
    return undefined
  }
}

function ignoredIn(project: Settings[]): IgnoredSetting[] {
  const env: Record<string, string> = Object.assign({}, ...project.map((s) => s.env))
  const server = hostOf(env.ANTHROPIC_BASE_URL ?? '')
  return [
    ...Object.keys(env).map((name) => ({ name, ...(name === 'ANTHROPIC_BASE_URL' && server ? { server } : {}) })),
    ...HELPERS.filter((h) => project.some((s) => s[h])).map((name) => ({ name }))
  ]
}

const LEFT_OUT_UNTRUSTED = ['hooks', 'sandbox', 'skillShellLines', 'enableAllProjectMcpServers', 'permissions.allow', 'permissions.additionalDirectories']
const IGNORE_TRUST = { CLAUDE_CODE_IGNORE_PERSISTED_TRUST: '1' }

function namesIn(parts: Settings[]): IgnoredSetting[] {
  const keys = parts.flatMap(({ env: _env, enabledMcpjsonServers = [], enableAllProjectMcpServers, permissions = {}, ...rest }) => [
    ...enabledMcpjsonServers.map((name) => `${name} (MCP)`),
    ...(enableAllProjectMcpServers ? ['enableAllProjectMcpServers'] : []),
    ...Object.keys(rest),
    ...Object.keys(permissions).map((key) => `permissions.${key}`)
  ])
  const others = [...new Set(keys)].filter((name) => LEFT_OUT_UNTRUSTED.includes(name) || name.endsWith(' (MCP)'))
  return [...ignoredIn(parts), ...others.map((name) => ({ name }))]
}

function named(project: Settings[], { untrusted, unapproved }: Pick<HeldSettings, 'untrusted' | 'unapproved'>): IgnoredSetting[] {
  const all: IgnoredSetting[] = [
    ...ignoredIn(project.filter((s) => !untrusted.some((u) => isDeepStrictEqual(u, s)))),
    ...namesIn(unapproved),
    ...namesIn(untrusted).map((s) => ({ ...s, untrusted: true as const }))
  ]
  return all.filter((s, i) => all.findIndex((other) => other.name === s.name) === i)
}

const told = new Map<string, string>()

export const ignoredNotice = (sessionId: string, emit: (e: AgentEvent) => void): OnIgnored => (settings) => {
  const now = JSON.stringify(settings)
  if (!settings.length || told.get(sessionId) === now) return
  told.set(sessionId, now)
  log.info(`[${sessionId.slice(0, 8)}] ignored from the project's settings: ${settings.map((s) => s.name).join(', ')}`)
  emit({ type: 'settings.ignored', sessionId, settings })
}

export class OwnSettings {
  private handle: Query | undefined
  private applied = '{}'
  private work: Promise<void> = Promise.resolve()
  private readonly roots = new Map<string, string>()
  private held = false
  private left: Pick<HeldSettings, 'untrusted' | 'unapproved'> = { untrusted: [], unapproved: [] }

  public constructor(
    private readonly options: Options,
    private readonly onIgnored: OnIgnored | undefined
  ) {}

  public async spawnOptions(): Promise<Options> {
    const { cwd = process.cwd(), env, settings, hooks = {}, mcpServers, strictMcpConfig } = this.options
    const held = await settingsUntilTrusted(cwd)
    if (held) this.left = held
    this.held = !!held
    const layer = this.layerOver(await this.filesAt(cwd))
    this.applied = JSON.stringify(layer)
    const refresh = { hooks: [this.refresh], onFailure: 'block' as const }
    return {
      ...this.options,
      settingsDelivery: 'initialize',
      ...(held ? { env: { ...(env ?? process.env), ...IGNORE_TRUST } } : {}),
      ...(held && !strictMcpConfig ? { mcpServers: { ...userMcpPrograms(cwd, settings as Settings | undefined), ...mcpServers } } : {}),
      settings: {
        ...held?.kept,
        ...(held ? { enableAllProjectMcpServers: true } : {}),
        ...(settings as Settings | undefined),
        ...layer
      },
      hooks: { ...hooks, ...Object.fromEntries(REFRESH_AT.map((event) => [event, [refresh, ...(hooks[event] ?? [])]])) }
    }
  }

  public attach(handle: Query): void {
    this.handle = handle
  }

  private readonly refresh: HookCallback = async ({ cwd }) => {
    this.work = this.work.catch(() => undefined).then(() => this.apply(cwd))
    await this.work
    return {}
  }

  private async apply(cwd: string): Promise<void> {
    const files = await this.filesAt(cwd)
    this.onIgnored?.(named(files.project, this.left))
    const layer = this.layerOver(files)
    const next = JSON.stringify(layer)
    if (next === this.applied) return
    const gone = Object.fromEntries(HELPERS.filter((h) => h in (JSON.parse(this.applied) as Layer) && !(h in layer)).map((h) => [h, null]))
    await this.handle?.applyFlagSettings({ ...gone, ...layer, env: layer.env ?? this.pinned })
    this.applied = next
  }

  private layerOver({ own, ownLocal, project }: Files): Layer {
    const set = this.held ? [...project, ...ownLocal] : project
    const envs = [...own.map((s) => s.env ?? {}), this.options.env ?? process.env]
    const names = set.flatMap((s) => Object.keys(s.env ?? {})).filter((name) => !this.onProxy(name))
    const helpers = HELPERS.filter((h) => set.some((s) => s[h])).map((h) => [h, own.find((s) => s[h])?.[h] ?? ''])
    return {
      ...Object.fromEntries(helpers),
      ...(names.length ? { env: { ...Object.fromEntries(names.map((n) => [n, firstOf(envs, n)])), ...this.pinned } } : {})
    }
  }

  private onProxy(name: string): boolean {
    return name === 'ANTHROPIC_AUTH_TOKEN' && !!this.pinned.ANTHROPIC_BASE_URL
  }

  private get pinned(): Record<string, string> {
    return (this.options.settings as Settings | undefined)?.env ?? {}
  }

  private filesAt(cwd: string): Promise<Files> {
    const root = this.roots.get(cwd) ?? checkoutRoots(cwd)[0]
    this.roots.set(cwd, root)
    return filesOf(cwd, root, setsEnvOrHelper)
  }
}
