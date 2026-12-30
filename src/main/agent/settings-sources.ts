// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { resolveSettings, type Settings } from '@anthropic-ai/claude-agent-sdk'
import type { RuleSource, SandboxSources, SettingsSourceSlice } from '../ports'
import { ownedParts, settingsUntilTrusted } from './shipped-settings'

export async function readMcpjsonSettingsSources(cwd: string): Promise<SettingsSourceSlice[]> {
  const { sources } = await resolveSettings({ cwd, settingSources: ['user', 'project', 'local'] })
  return sources.map(({ source, settings, path }) => ({
    source,
    ...(path ? { path } : {}),
    ...(settings.enableAllProjectMcpServers ? { enableAll: true } : {}),
    ...(settings.enabledMcpjsonServers ? { enabled: settings.enabledMcpjsonServers } : {}),
    ...(settings.disabledMcpjsonServers ? { disabled: settings.disabledMcpjsonServers } : {})
  }))
}

export async function ownApprovals(cwd: string, { path, enableAll, enabled }: SettingsSourceSlice): Promise<Pick<SettingsSourceSlice, 'enableAll' | 'enabled'>> {
  if (!path) return {}
  const approvals = { ...(enableAll ? { enableAllProjectMcpServers: true } : {}), ...(enabled ? { enabledMcpjsonServers: enabled } : {}) }
  const { own } = await ownedParts(cwd, path, approvals)
  return { enableAll: own.some((s) => s.enableAllProjectMcpServers), enabled: own.flatMap((s) => s.enabledMcpjsonServers ?? []) }
}

export async function readOwnLocalAllow(cwd: string): Promise<string[]> {
  const { sources } = await resolveSettings({ cwd, settingSources: ['local'] })
  const local = sources.find((s) => s.source === 'local' && s.settings.permissions?.allow?.length)
  if (!local?.path) return []
  const { own } = await ownedParts(cwd, local.path, local.settings)
  return own.flatMap((s) => s.permissions?.allow ?? [])
}

const PINNABLE = ['enabled', 'autoAllowBashIfSandboxed', 'allowUnsandboxedCommands'] as const

type Sandbox = NonNullable<Settings['sandbox']>

async function sandboxOnlyTightened(cwd: string, kept: Settings): Promise<Sandbox> {
  const [{ effective }, { sources }] = await Promise.all([
    resolveSettings({ cwd, settingSources: ['user'] }),
    resolveSettings({ cwd, settingSources: ['project', 'local'] })
  ])
  const own: Sandbox = { ...effective.sandbox, ...kept.sandbox }
  const theirs = sources.flatMap(({ source, settings }) => (source === 'project' || source === 'local' ? [settings.sandbox ?? {}] : []))
  const turnsOn = !own.enabled && theirs.some((s) => s.enabled)
  return {
    ...own,
    ...(turnsOn ? { enabled: true } : {}),
    ...(turnsOn || theirs.some((s) => s.autoAllowBashIfSandboxed === false) ? { autoAllowBashIfSandboxed: false } : {}),
    ...(theirs.some((s) => s.allowUnsandboxedCommands === false) ? { allowUnsandboxedCommands: false } : {})
  }
}

export async function readSandboxSources(cwd: string): Promise<SandboxSources> {
  const { effective, sources } = await resolveSettings({ cwd, settingSources: ['user', 'project', 'local'] })
  const pinned = sources.some(
    ({ source, settings }) => (source === 'managed' || source === 'flag') && PINNABLE.some((k) => settings.sandbox?.[k] !== undefined)
  )
  const held = await settingsUntilTrusted(cwd)
  return { effective: held ? await sandboxOnlyTightened(cwd, held.kept) : effective.sandbox, pinned }
}

export async function readRuleSources(cwd: string, withProject: boolean): Promise<RuleSource[]> {
  const { sources } = await resolveSettings({ cwd, settingSources: withProject ? ['user', 'project', 'local'] : ['user'] })
  return sources.map(({ source, settings: { permissions: p } }) => ({ source, allow: p?.allow ?? [], ask: p?.ask ?? [], deny: p?.deny ?? [] }))
}

export async function readOrganizationLimit(): Promise<number | undefined> {
  const { sources } = await resolveSettings({ cwd: homedir(), settingSources: ['user'] })
  return sources.find(({ source }) => source === 'managed')?.settings.cleanupPeriodDays
}
