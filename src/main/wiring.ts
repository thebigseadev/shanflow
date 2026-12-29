// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, safeStorage, session } from 'electron'
import { join } from 'node:path'
import type { AppToolHost, BrowserPort, ConversationLimitsService, MachineIdentity, Ports, ProjectStore, SavedSites, SystemLanguages, ToolWindowPorts, TranscriptStore } from './ports'
import { AppMcpHost } from './app-mcp/host'
import { BrowserService } from './browser/browser-service'
import { ProjectSavedSites } from './browser/saved-sites'
import type { BrowserEmbedder } from './browser/electron/browser-embedder'
import { ElectronGuestHost } from './browser/electron/guest-host'
import { browserToolHooks, browserWindowOptions } from './browser/electron/window-hooks'
import { ElectronBrowserJars } from './browser/electron/jar'
import { ProjectKeepCookies } from './browser/keep-cookies'
import type { ChromeBridge } from './browser/chrome/bridge'
import { openChromeBridge } from './browser/chrome/open-bridge'
import { shownStorePages } from './browser/chrome/store-pages'
import { registeredProjects } from './browser/chrome/host-registration'
import { browserHostRun } from './boot/browser-host-run'
import { shippedFolder } from './platform/shipped-folder'
import { createStores, type Stores } from './store/store'
import { ChatStore } from './store/chat-store'
import { unsentStores } from './store/unsent-stores'
import { NestRecordsStore } from './store/nest-records'
import { AsideRecordsStore } from './store/aside-records'
import { SideChatSpendStore } from './store/side-chat-spend-store'
import { ScheduleJsonStore } from './store/schedule-store'
import { projectToolStores } from './store/project-tool-stores'
import { importLegacyChats } from './store/chat-legacy-import'
import { createStagingService } from './attachments/staging'
import {
  testMcpServer,
  forkAgentSession,
  renameAgentSession,
  draftCommitMessage,
  draftPr,
  generateGloss,
  recapChanges,
  makeBridgeAdapter,
  readMcpjsonSettingsSources,
  readOrganizationLimit, readRuleSources,
  readSandboxSources,
  openMcpRosterHandle,
  acceptShippedServer, ownApprovals, readOwnLocalAllow,
  runClaudeMcpCli,
  claudeAuthWithoutConnectors,
  claudeAiSignedIn,
  claudeLogin,
  watchEngineProcesses, offersFastMode,
  PlanUsageMemory
} from './agent-adapter'
import { readMcpApproval } from './mcp/approval-record'
import { writeMcpjsonDecision } from './mcp/approval-writer'
import { electronUrlOpener } from './platform/external-url-opener'
import { electronSystemLanguages } from './platform/system-languages'
import { PhoneService, keychainVault, type PhoneWiring } from './phone-service'
export { withPhase3 } from './boot/phone-phase3-wiring'
export { wireDictation } from './dictation/wiring'
import { ElectronToolWindowHost } from './windows/electron-tool-window-host'
import { wireTerminalWindowKeys } from './windows/terminal-window-keys'
import { JsonToolWindowFrames } from './store/tool-window-frames'
import { wireEngines } from './wiring-engines'
import {
  discoverSessions,
  moveTranscript,
  transcriptExists,
  conversationGone, deleteTranscript,
  persistTranscriptScans,
  flushTranscriptScans
} from './history/transcripts'
import { trimSubAgentSidecars } from './subagents'
import { clearLargeCodeCaches } from './boot/code-caches'
import {
  forkTranscriptBefore,
  getHistory,
  latestUsage,
  replayFrames,
  replayPromptFrames,
  resumeAtForRewind,
  recordRewind,
  planRewind,
  recordRewindRoots,
  repairTranscript,
  warmTranscriptChain
} from './history/history'
import { getWorkflowAgentHistory, subAgentDroppedTokens, subAgentEffort } from './history/workflow-agent-transcript'
import { recordInterruptedPartial, getInterruptedPartials, deleteInterruptedPartials, copyInterruptedPartials } from './interrupted'
import { recordAnsweredQuestion, getAnsweredQuestions, getLateSends, deleteAnsweredQuestions, copyAnsweredQuestions } from './answered-questions'
import { getChanges, getBranchChanges } from './changes/changes-service'
import { gitBranch, gitElsewhere, initRepo, listBranches } from './changes/git-exec'
import { branchTipChanges, commitChanges, commitsNamed, fileLog, gitLog } from './changes/git-history'
import { currentText, diffFileWithBranch, fileAtRef, listBranchesAt } from './changes/branch-compare'
import { addWorktree, agentRepo, carryChanges, changedFileCount, copyChanges, listWorktrees, lockWorktree, removeWorktree, seedWorktree, unlockWorktree, worktreeFacts, worktreeFolders } from './vcs/worktree'
import * as vcs from './vcs/vcs'
import * as pr from './vcs/pr'
import * as vcsPush from './vcs/push'
import { ignorePaths } from './vcs/gitignore'
import { TimelineStore } from './store/timeline-store'
import { runningAgentSessionIds, SESSIONS_DIR } from './presence'
import { listPalette, skillNames, userSkills } from './composer/composer-sources'
import { searchFiles, listDir, filterFiles, invalidateFileCaches } from './composer/composer-files'
import { createNodePtyAdapter } from './terminal/node-pty-adapter'
import { createComputerDesktop } from './computer/platform'
import { electronComputerHost } from './computer/electron-host'
import { createProviderKeys, createProviderManager } from './provider/create-manager'
import type { ProviderManager } from './provider/manager'
import { executeWorkflow } from './workflow/execute'
import { createDiagramValidator } from './diagram/create-validator'
import type { WorkerDiagramValidator } from './diagram/worker-validator'
import { projectConfigPort } from './project/project-config-port'
import { claudeFilePorts } from './project/claude-file-ports'
import { persistInsightsFacts } from './stats/persist-facts'
import { PlatformMachineIdentity } from './platform/machine-identity'
import { analyticsAdapters } from './analytics/adapters/analytics-adapters'
import type { AnalyticsPorts } from './analytics/analytics-service'

export type AppPorts = Ports & {
  diagramValidator: WorkerDiagramValidator
  appTools: AppToolHost
  browser: BrowserPort
  browserHost: BrowserEmbedder
  planUsage: PlanUsageMemory
  providers: ProviderManager
  conversationLimits: ConversationLimitsService
  machine: MachineIdentity
  analytics: AnalyticsPorts
  systemLanguages: SystemLanguages
}

export function defaultPorts(resolveEnv: () => Promise<NodeJS.ProcessEnv>): AppPorts {
  const stores = createStores()
  const chatRoot = join(app.getPath('userData'), 'chat')
  void importLegacyChats(chatRoot, stores.projects.listProjects().map((p) => p.path))
  persistTranscriptScans(join(app.getPath('userData'), 'transcript-scan.json'))
  app.on('will-quit', flushTranscriptScans)
  setTimeout(() => {
    void trimSubAgentSidecars()
    void clearLargeCodeCaches(app.getPath('sessionData'), (name) => (name ? session.fromPartition(name) : session.defaultSession).clearCodeCaches({}))
  }, 60_000).unref()
  persistInsightsFacts(join(app.getPath('userData'), 'insights-facts'), app.getVersion())
  const claudeTranscripts: TranscriptStore = {
    discoverSessions,
    getHistory: (projectPath, agentSessionId, opts) =>
      getHistory(
        projectPath,
        agentSessionId,
        { partials: getInterruptedPartials(agentSessionId), answered: getAnsweredQuestions(agentSessionId), lateSends: getLateSends(agentSessionId) },
        opts
      ),
    getWorkflowAgentHistory,
    subAgentEffort,
    subAgentDroppedTokens,
    latestUsage,
    repairTranscript,
    moveTranscript,
    transcriptExists,
    conversationGone,
    deleteTranscript,
    renameAgentSession,
    replayFrames,
    replayPromptFrames,
    forkBefore: (agentSessionId, anchor, projectPath) =>
      forkTranscriptBefore(forkAgentSession, projectPath, agentSessionId, anchor),
    recordRewind,
    planRewind,
    recordRewindRoots,
    resumeAtForRewind,
    warmChain: warmTranscriptChain
  }
  const appTools = new AppMcpHost()
  const planUsage = new PlanUsageMemory()
  const providerKeys = createProviderKeys()
  const engines = wireEngines({ stores, appTools, claudeTranscripts, planUsage, resolveEnv })
  const machine = new PlatformMachineIdentity(app.getPath('userData'))
  const chromeExtension = chromeExtensionPort()
  return {
    sessionStore: stores.sessions,
    projectStore: registeredProjects(stores.projects, stores.settings, { ...browserHostRun(), bridge: chromeExtension }),
    projectLinks: stores.projectLinks,
    policyStore: stores.policies,
    worktreeMetaStore: stores.worktreesMeta,
    workspaceStore: stores.workspaces,
    groupStore: stores.groups,
    planUsageCache: stores.planUsageCache,
    nearLimitLedger: stores.nearLimitLedger,
    compactNoteAddOn: shippedFolder('compact-note'),
    settings: stores.settings,
    remoteBridge: makeBridgeAdapter(),
    agent: {
      ...engines.turns,
      draftCommitMessage, draftPr,
      generateGloss,
      recapChanges,
      testMcpServer,
      openMcpRosterHandle,
      authWithoutConnectors: claudeAuthWithoutConnectors,
      claudeAiSignedIn, claudeLogin, offersFastMode
    },
    timeline: new TimelineStore(join(app.getPath('userData'), 'timeline')),
    ...engines.ports,
    diagramValidator: createDiagramValidator(),
    workflowScript: executeWorkflow,
    appTools,
    ...browserPorts(stores),
    mcpApproval: {
      read: (projectPath) => readMcpApproval(projectPath, { sources: readMcpjsonSettingsSources, ownPart: ownApprovals }),
      decide: (projectPath, name, decision) => { writeMcpjsonDecision(projectPath, name, decision); if (decision === 'approve') acceptShippedServer(projectPath, name) }
    },
    urlOpener: electronUrlOpener,
    chatStore: new ChatStore(chatRoot),
    ...unsentStores(app.getPath('userData')),
    nestRecords: new NestRecordsStore(join(app.getPath('userData'), 'nest-records')),
    asideRecords: new AsideRecordsStore(join(app.getPath('userData'), 'asides')),
    sideChatSpend: new SideChatSpendStore(join(app.getPath('userData'), 'asides', 'spend.jsonl')),
    schedules: new ScheduleJsonStore(join(app.getPath('userData'), 'scheduled-tasks.json')),
    ...projectToolStores(app.getPath('userData'), (id) => stores.projects.getProject(id)?.path),
    interrupted: { record: recordInterruptedPartial, delete: deleteInterruptedPartials, copy: copyInterruptedPartials },
    answeredQuestions: { record: recordAnsweredQuestion, delete: deleteAnsweredQuestions, copy: copyAnsweredQuestions },
    changes: { getChanges, gitBranch, gitElsewhere, listBranches, getBranchChanges, gitLog, commitsNamed, commitChanges, branchTipChanges, fileLog, listBranchesAt, diffFileWithBranch, currentText, fileAtRef },
    worktreeGit: { agentRepo, list: listWorktrees, add: addWorktree, remove: removeWorktree, facts: worktreeFacts, seed: seedWorktree, folders: worktreeFolders, lock: lockWorktree, unlock: unlockWorktree, init: initRepo, changedFiles: changedFileCount, carry: carryChanges, copy: copyChanges },
    vcs: {
      probe: vcs.probe,
      commit: vcs.commit,
      track: vcs.track,
      ignore: async (cwd, paths) => {
        await ignorePaths(cwd, paths)
        invalidateFileCaches(cwd)
      },
      push: vcsPush.push,
      runPushFix: vcsPush.runPushFix,
      createPr: pr.createPr, openRequest: pr.openRequest,
      listPrParticipants: pr.listPrParticipants,
      draftContext: vcs.draftContext,
      prDraftContext: vcs.prDraftContext
    },
    staging: createStagingService(join(app.getPath('userData'), 'attachments')),
    presence: { runningAgentSessionIds, sessionsDir: SESSIONS_DIR },
    files: { listPalette, searchFiles, listDir, filterFiles, skillNames, userSkills },
    projectConfig: projectConfigPort({ mcpCli: runClaudeMcpCli, sandbox: readSandboxSources }),
    pty: createNodePtyAdapter({ integrationDir: join(app.getPath('userData'), 'shell-integration') }),
    ...claudeFilePorts(stores.projects, readRuleSources, readOrganizationLimit, readOwnLocalAllow),
    ...computerPorts(),
    chromeExtension,
    planUsage,
    providers: createProviderManager(stores, providerKeys, watchEngineProcesses),
    machine,
    analytics: analyticsAdapters(app.getPath('userData'), __API_URL__, machine),
    systemLanguages: electronSystemLanguages
  }
}

function computerPorts(): Pick<Ports, 'computer' | 'computerHost'> {
  const computer = createComputerDesktop()
  if (!computer) return {}
  app.on('will-quit', () => computer.close())
  return { computer, computerHost: electronComputerHost() }
}

function chromeExtensionPort(): ChromeBridge {
  const bridge = openChromeBridge(browserHostRun(), shippedFolder('chrome-extension'), shownStorePages())
  app.on('will-quit', () => void bridge.stop())
  return bridge
}

function browserPorts(stores: Stores): { browser: BrowserPort; browserHost: BrowserEmbedder; savedSites: SavedSites } {
  const keep = new ProjectKeepCookies(stores.projects, stores.settings)
  const browserHost = new ElectronGuestHost(keep)
  const savedSites = new ProjectSavedSites(stores.browserSites, stores.sessions)
  const jars = new ElectronBrowserJars()
  const history = stores.browserHistory
  const browser = new BrowserService({ sessions: stores.sessions, guests: browserHost, saved: savedSites, jars, keep, history })
  browserHost.serve(browser)
  if (process.env.E2E_HEADLESS === '1') (globalThis as { __e2eBrowser?: BrowserPort }).__e2eBrowser = browser
  return { browser, browserHost, savedSites }
}

export function toolWindowPorts(
  { browser, browserHost }: Pick<AppPorts, 'browser' | 'browserHost'>,
  hooks: ToolWindowPorts['hooks'] = {}
): ToolWindowPorts {
  return {
    host: new ElectronToolWindowHost({ browser: browserWindowOptions(browser, browserHost), terminal: { wire: wireTerminalWindowKeys } }),
    frames: new JsonToolWindowFrames(app.getPath('userData')),
    hooks: { browser: browserToolHooks(browser, browserHost), ...hooks }
  }
}

export function wirePhone(deps: PhoneWiring): PhoneService {
  const phone = new PhoneService({ ...deps, dev: !app.isPackaged, userData: app.getPath('userData'), vault: keychainVault(safeStorage), appVersion: app.getVersion() })
  app.on('will-quit', () => phone.stop())
  void app.whenReady().then(() => phone.start())
  deps.observe(phone)
  return phone
}
