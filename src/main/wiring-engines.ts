// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, net } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentTurns, AppToolHost, Ports, TranscriptStore } from './ports'
import type { AppStores } from './store/open-stores'
import {
  startTurn,
  reviveRun,
  openAsideFork,
  seedCarriedSession,
  ClaudePlugins,
  claudeCrossAgents,
  hasProjectSettings,
  keepShippedSettingsAt,
  noteShippedSettings,
  readFolderTrustFrom,
  trustedInClaudeCode,
  type PlanUsageMemory
} from './agent-adapter'
import {
  cachedModelWindows,
  codexClientName,
  CodexDownloads,
  CodexEngine,
  CodexEngineMcpRoster,
  CodexMcpServers,
  CodexMcpSignIn,
  CodexHooks,
  CodexPalette,
  CodexPlugins,
  CodexSessionImport,
  codexLoginStamp
} from './codex-adapter'
import { AntigravityEngine } from './antigravity-adapter'
import { codexTurnWorkStore } from './codex-turn-work'
import { powershellEnv } from './boot/powershell-env'
import { SavedClaudeSkills } from './composer/claude-skill-catalog'
import { ClaudeHooks } from './project/claude-hooks'
import { skillNames } from './composer/composer-sources'
import { routeStartTurn, claudeOnlyRevive, claudeOnlyAsideFork } from './engine/turn-hinge'
import { EngineTranscripts } from './engine/engine-transcripts'
import { EngineSubAgents } from './engine/engine-subagents'
import { CarryRouter } from './engine/carry-router'
import { recordSubAgentMessage, getSubAgentRuns, getSubAgentMeta, deleteSubAgentRuns } from './subagents'
import { getInterruptedPartials } from './interrupted'
import { getSettledEntries } from './answered-questions'
import { electronUrlOpener } from './platform/external-url-opener'
import { trustedFolders } from './session/trusted-folders'

export interface EngineWiringDeps {
  stores: AppStores
  appTools: AppToolHost
  claudeTranscripts: TranscriptStore
  planUsage: PlanUsageMemory
  resolveEnv: () => Promise<NodeJS.ProcessEnv>
}

export type EnginePorts = Pick<
  Ports,
  | 'transcripts'
  | 'subagents'
  | 'carry'
  | 'codexEngine'
  | 'antigravityEngine'
  | 'crossAgents'
  | 'usageTurns'
  | 'mcpRosters'
  | 'mcpConfigs'
  | 'enginePalette'
  | 'enginePlugins'
  | 'engineHooks'
  | 'claudeSkills'
>

export function wireEngines(deps: EngineWiringDeps): { turns: AgentTurns; ports: EnginePorts } {
  const { stores, appTools, claudeTranscripts } = deps
  const claudeRuns = { planUsage: deps.planUsage }
  const folderGone = (cwd: string): boolean => !existsSync(cwd)
  const folderTrusted = trustedFolders(stores.projects)
  readFolderTrustFrom(folderTrusted)
  const codex = new CodexEngine({
    folderGone,
    folderTrusted,
    clientInfo: { name: codexClientName(!app.isPackaged), title: app.getName(), version: app.getVersion() },
    remoteIntent: {
      get: () => stores.settings.getSettings().codexRemoteControl === true,
      set: (on) => void stores.settings.saveSettings({ codexRemoteControl: on })
    },
    interruptedPartials: getInterruptedPartials,
    answeredQuestions: getSettledEntries,
    binarySetting: () => stores.settings.getSettings().codexBinaryPath,
    launch: { loginEnv: process.platform === 'win32' ? powershellEnv(app.getPath('documents')) : deps.resolveEnv },
    loginStamp: codexLoginStamp,
    downloads: new CodexDownloads({ root: join(app.getPath('userData'), 'codex-engine'), fetch: (url, init) => net.fetch(url, init) }),
    bundledCodex: join(process.resourcesPath, 'codex'),
    releaseKey: __UPDATE_PUBLIC_KEY__,
    modelsFile: join(app.getPath('userData'), 'codex-engine', 'models.json'),
    modelWindows: cachedModelWindows,
    turnWork: codexTurnWorkStore,
    limitHistory: stores.engineLimitHistory,
    appTools,
    guidedThreads: stores.guidedCodexThreads
  })
  const agyEnv: NodeJS.ProcessEnv = { ...process.env }
  void deps.resolveEnv().then((env) => Object.assign(agyEnv, env))
  const agy = new AntigravityEngine({
    userData: app.getPath('userData'),
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    env: agyEnv,
    sessionRecords: stores.sessionRecords,
    savedValues: stores.savedValues,
    folderTrusted,
    appTools,
    answeredQuestions: getSettledEntries,
    limitHistory: stores.engineLimitHistory
  })
  keepShippedSettingsAt(join(app.getPath('userData'), 'shipped-settings.json'))
  const turns: AgentTurns = {
    startTurn: routeStartTurn((p) => startTurn(p, claudeRuns), codex.startTurn.bind(codex), { antigravity: agy.startTurn.bind(agy) }),
    reviveRun: claudeOnlyRevive((p) => reviveRun(p, claudeRuns)),
    openAsideFork: claudeOnlyAsideFork(openAsideFork),
    folderGone,
    hasProjectSettings,
    noteShippedSettings,
    trustedInClaudeCode
  }
  const claudePlugins = new ClaudePlugins()
  const transcripts = new EngineTranscripts(claudeTranscripts, codex.transcripts, { antigravity: agy.transcripts })
  const ports: EnginePorts = {
    transcripts,
    subagents: new EngineSubAgents(
      { record: recordSubAgentMessage, getRuns: getSubAgentRuns, getMeta: getSubAgentMeta, delete: deleteSubAgentRuns },
      codex.transcripts,
      { antigravity: agy.transcripts }
    ),
    carry: new CarryRouter({
      history: transcripts,
      claude: claudeTranscripts,
      codex: new CodexSessionImport(() => codex.rpc()),
      seedClaude: seedCarriedSession,
      external: (e) => ({ codex: ports.codexEngine, antigravity: ports.antigravityEngine })[e]
    }),
    codexEngine: codex,
    antigravityEngine: agy,
    crossAgents: { claude: claudeCrossAgents, codex, antigravity: agy },
    usageTurns: { codex: codexTurnWorkStore, antigravity: agy.records },
    mcpRosters: {
      codex: new CodexEngineMcpRoster(
        codex.mcp,
        new CodexMcpSignIn({ rpc: () => codex.rpc(), opener: electronUrlOpener, refreshApps: () => codex.mcp.refreshApps() })
      ),
      antigravity: agy.mcp
    },
    mcpConfigs: { codex: new CodexMcpServers(() => codex.rpc()), antigravity: agy.mcpConfig },
    enginePalette: { codex: new CodexPalette(() => codex.rpc(), folderTrusted), antigravity: agy.palette },
    claudeSkills: new SavedClaudeSkills({
      file: join(app.getPath('userData'), 'claude-skills.json'),
      disk: skillNames,
      roster: (cwd) => claudePlugins.roster(cwd)
    }),
    engineHooks: {
      claude: new ClaudeHooks((cwd, scope) => claudePlugins.config(cwd, scope)),
      codex: new CodexHooks(() => codex.rpc(), folderTrusted)
    },
    enginePlugins: {
      claude: claudePlugins,
      codex: new CodexPlugins(() => codex.rpc(), () => codex.mcp.heldApps()),
      antigravity: agy.plugins
    }
  }
  return { turns, ports }
}
