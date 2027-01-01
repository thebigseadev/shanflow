// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExternalEngine, ModelId, OptionOverrides, Session, SessionOptions } from '@shared/protocol'
import { ownRoot, sessionRoot } from '@shared/protocol'
import { appOptionLayer, resolveSessionOptions } from '@shared/options'
import { sessionEngine } from '@shared/engines'
import { parseProviderModel } from '@shared/providers'
import { usesChrome } from '@shared/browser-levels'
import { deniedMcpTools, quarantinedMcpTools, resolveActiveMcp } from '@shared/mcp'
import type { HelperRun, McpApproval, Ports, ResolvedTurnConfig, SessionMapUse, TurnConfig } from '../../ports'
import { spawnRejectedMcpjson } from '../../mcp/mcpjson-spawn-gate'
import { forkedFolderNote, movedFolderNote } from '../../prompts/forked-folder'
import { FRESH_CHECKOUT } from '../../transcript'
import { claudeProvider } from '../claude-login'

export function resolveEnableWorkflows(dynamicWorkflows: 'on' | 'off' | undefined): boolean | undefined {
  return dynamicWorkflows === 'on' ? true : dynamicWorkflows === 'off' ? false : undefined
}

type TurnConfigResolverPorts = Pick<Ports, 'settings' | 'projectStore' | 'projectConfig' | 'staging' | 'agent' | 'files'> &
  Partial<Pick<Ports, 'chromeExtension' | 'claudeSkills' | 'providers'>>

const sdkSkillName = (n: string): boolean => n !== '' && n.trim() === n && !/[(),\p{Cc}]/u.test(n) && !n.endsWith('*')

export const REVIEW_BLOCKED_TOOLS: readonly string[] = ['Edit', 'Write', 'NotebookEdit', 'MultiEdit']

function forkedFolder({ forkedFolder, movedFolder, worktree }: Session): Pick<TurnConfig, 'forkedFolderNote'> {
  const from = forkedFolder ?? movedFolder
  if (!from || !worktree) return {}
  const note = forkedFolder ? forkedFolderNote : movedFolderNote
  return { forkedFolderNote: `${note({ folder: worktree.path, branch: worktree.branch, from })}\n${FRESH_CHECKOUT}` }
}

const reviewing = ({ readOnly, looksFreely }: Session): Pick<TurnConfig, 'review' | 'looksFreely'> =>
  readOnly === 'review' ? { review: true, ...(looksFreely ? { looksFreely } : {}) } : {}

export interface TurnMcpInputs {
  approvalOf(projectPath: string): McpApproval
  boardOn?(projectId: string): boolean
  sessionMapFor?(session: Session): SessionMapUse | undefined
}

export class TurnConfigResolver {
  public constructor(
    private ports: TurnConfigResolverPorts,
    private mcp: TurnMcpInputs
  ) {}

  public effectiveOptions(session: Session, perCall: OptionOverrides = {}): SessionOptions {
    const project = this.ports.projectStore.getProject(session.projectId)?.settings
    const resolved = resolveSessionOptions(sessionEngine(session), {
      app: appOptionLayer(this.ports.settings.getSettings()),
      project,
      session: session.options,
      perCall
    })
    const ephemeral = this.ports.settings.getEphemeralEffort(session.id)
    if (ephemeral && perCall.thinking === undefined) resolved.thinking = ephemeral
    if (session.readOnly === 'review') resolved.permissionMode = 'default'
    if (resolved.fastMode && sessionEngine(session) === 'claude' && this.ports.agent.offersFastMode?.(resolved.model) === false) resolved.fastMode = undefined
    return resolved
  }

  public helperRun(session?: Session, wanted: ModelId = this.ports.settings.getSettings().helperModel): HelperRun | null {
    const { providers } = this.ports
    if (!providers) return { model: wanted }
    const model = session && sessionEngine(session) === 'claude' ? this.effectiveOptions(session).model : wanted
    return providers.helper({ provider: this.providerOf(model), model }, wanted)
  }

  private providerOf(model: ModelId): string {
    return parseProviderModel(model).provider ?? claudeProvider(this.ports.providers)
  }

  public resolveTurnConfig(session: Session, perCall: OptionOverrides): ResolvedTurnConfig {
    const options = this.effectiveOptions(session, perCall)
    const engine = sessionEngine(session)
    if (engine !== 'claude') return this.externalTurnConfig(session, engine, options)
    const root = ownRoot(session)
    const servers = this.ports.projectConfig.listMcpServers(root)
    const configuredMcp = [...new Set(servers.map((s) => s.name))]
    const projectServers = servers.filter((s) => s.scope === 'project').map((s) => s.name)
    const rejectedMcpjson = spawnRejectedMcpjson(projectServers, this.mcp.approvalOf(session.projectPath))
    const migrated = this.ports.projectStore.getProject(session.projectId)?.mcpOverridesMigratedAt
    const legacyDisabled = migrated ? [] : this.ports.projectConfig.readMcpOverrides(root)
    const disabled = [...legacyDisabled, ...(options.mcpOff ?? [])]
    const pluginOff = disabled.filter((n) => n.startsWith('plugin:'))
    const disallowedMcpTools = [
      ...deniedMcpTools([...configuredMcp, ...pluginOff], disabled),
      ...quarantinedMcpTools(configuredMcp),
      ...(session.readOnly === 'review' ? REVIEW_BLOCKED_TOOLS : [])
    ]
    const provider = this.providerOf(options.model)
    return {
      engine: 'claude',
      model: options.model,
      provider,
      permissionMode: options.permissionMode,
      thinking: options.thinking,
      enableWorkflows:
        options.thinking === 'ultra' || options.thinking === 'max'
          ? true
          : resolveEnableWorkflows(this.ports.projectStore.getProject(session.projectId)?.dynamicWorkflows),
      enableFileCheckpointing: true,
      fallbackModel: options.fallbackModel,
      disallowedMcpTools,
      ...(rejectedMcpjson.length ? { rejectedMcpjson } : {}),
      ...(this.ports.settings.getSettings().claudeAiConnectors === false ? { connectorsOff: true as const } : {}),
      ...this.chromeRoute(session, provider),
      ...this.nextSteps(),
      ...this.projectTools(session),
      userMcpServers: {},
      cwd: root,
      ...(this.ports.projectStore.getProject(session.projectId)?.trustedRoot ? { trusted: true as const } : {}),
      ...reviewing(session),
      ...forkedFolder(session),
      additionalDirectories: [this.ports.staging.dir(session.id)],
      extraDirs: session.extraDirs,
      ...this.skills(options, root),
      outputStyle: options.outputStyle,
      fastMode: options.fastMode,
      expectedMcpServers: resolveActiveMcp(configuredMcp, [...disabled, ...rejectedMcpjson])
    }
  }

  public onClaudeInChrome(session: Session): boolean {
    if (sessionEngine(session) !== 'claude') return false
    return !!this.chromeRoute(session, this.providerOf(this.effectiveOptions(session).model)).chrome
  }

  private skills(options: SessionOptions, root: string): Pick<TurnConfig, 'skills' | 'skillsOff'> {
    if (!options.skillsOff?.length) return { skills: options.skills }
    const off = new Set(options.skillsOff)
    const known = new Set([...this.ports.files.skillNames(root), ...(this.ports.claudeSkills?.engineSkills(root) ?? [])])
    return { skills: [...known].filter((n) => !off.has(n) && sdkSkillName(n)), skillsOff: [...off].sort() }
  }

  private projectTools(session: Session): Pick<TurnConfig, 'board' | 'sessionMap'> {
    const sessionMap = this.mcp.sessionMapFor?.(session)
    return {
      ...(this.mcp.boardOn?.(session.projectId) ? { board: true } : {}),
      ...(sessionMap ? { sessionMap } : {})
    }
  }

  private nextSteps(): { nextStepsOff?: true } {
    return this.ports.settings.getSettings().suggestNextSteps === false ? { nextStepsOff: true } : {}
  }

  private chromeRoute(session: Session, provider: string): { chrome?: true; chromeExtension?: true } {
    const pick = this.ports.projectStore.getProject(session.projectId)?.claudeBrowser
    if (!this.usesChrome(session) || session.readOnly === 'review') return {}
    if (pick === 'shanflow') return { chromeExtension: true }
    if (pick === 'claude-in-chrome' && this.mayUseClaudeInChrome(provider)) return { chrome: true }
    const ours = this.chromeExtension(session)
    if (ours.chromeExtension) return ours
    return this.chromeEligible(session, provider) ? { chrome: true } : {}
  }

  private mayUseClaudeInChrome(provider: string): boolean {
    const login = this.ports.agent.claudeLogin?.()
    return provider === 'anthropic' && (login === null || login === 'unread')
  }

  private chromeExtension(session: Session): { chromeExtension?: true } {
    const on =
      this.usesChrome(session) &&
      session.readOnly !== 'review' &&
      this.ports.chromeExtension?.known() === true
    return on ? { chromeExtension: true } : {}
  }

  private usesChrome(session: Session): boolean {
    return usesChrome(this.ports.projectStore.getProject(session.projectId), this.ports.settings.getSettings())
  }

  private chromeEligible(session: Session, provider: string): boolean {
    return (
      this.usesChrome(session) &&
      provider === 'anthropic' &&
      session.readOnly !== 'review' &&
      this.ports.agent.claudeAiSignedIn?.() === true
    )
  }

  private externalTurnConfig(session: Session, engine: ExternalEngine, options: SessionOptions): ResolvedTurnConfig {
    return {
      engine,
      model: options.model,
      permissionMode: options.permissionMode,
      thinking: options.thinking,
      ...(options.network !== undefined ? { network: options.network } : {}),
      ...this.nextSteps(),
      ...this.chromeExtension(session),
      ...this.projectTools(session),
      disallowedMcpTools: [],
      userMcpServers: {},
      cwd: sessionRoot(session),
      ...reviewing(session),
      ...forkedFolder(session),
      additionalDirectories: this.directories(session),
      fastMode: options.fastMode,
      expectedMcpServers: [],
      ...(options.compactAt !== undefined ? { compactAt: options.compactAt } : {}),
      ...(engine === 'codex' && options.codexSkillsOff?.length ? { codexSkillsOff: options.codexSkillsOff } : {})
    }
  }

  private directories(session: Session): string[] {
    return [this.ports.staging.dir(session.id), ...(session.extraDirs ?? [])]
  }
}
