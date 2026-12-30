// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import './boot/bootstrap'
import { app } from 'electron'
import { join } from 'path'
import { homedir } from 'os'
import { SessionManager } from './session/session-manager'
import { showLostWorktrees } from './session/session-removal'
import { wireTerminals } from './boot/terminal-wiring'
import { SmartRunManager } from './smart-run/smart-run-manager'
import { wireUpdates } from './boot/update-wiring'
import { appChannel } from './boot/app-channel'
import { claudeSignInCounter, wireAnalytics } from './boot/analytics-wiring'
import { UsageEventTap } from './analytics/usage-event-tap'
import { signedInOnce } from './analytics/signed-in'
import { SmartRunStore } from './smart-run/smart-run-store'
import { resolveLoginShellEnv } from './boot/shell-env'
import { countEngineAuth, wireEngineAuthEvents, wireEngineEvents, wireMcpRosterEvents } from './boot/engine-events'
import { externalEngines, limitFeed } from './ports'
import { wireNearLimit } from './boot/near-limit-wiring'
import { claudeEngineAccount, showFirstClaudeReading, wireAccounts } from './boot/account-wiring'
import { fanOutSessionEvents } from './boot/session-event-fanout'
import { modelCatalog } from './boot/model-catalog'
import {
  adoptLoginShellEnv,
  analyzeSmartRun,
  claudeAccount,
  claudeLogin,
  ClaudeSignInService,
  forgetClaudeAccount,
  diagnoseSmartRunFailure,
  getSupportedModels,
  isSupportedModel,
  keepClaudeProbeAt,
  probedSignIn,
  refreshClaudeCatalog,
  refreshStaleClaudeCatalog,
  proposeStdinAnswers,
  steerSmartRun
} from './agent-adapter'
import { defaultPorts, toolWindowPorts, wireDictation, wirePhone, withPhase3 } from './wiring'
import { getContextStats } from './stats/context-stats'
import { getUsageStats } from './stats/usage-stats'
import { UsageStatsCache } from './stats/usage-stats-cache'
import { ChangesWatchers } from './changes/changes-watcher'
import { LocalHistoryCapture, defaultLocalHistoryGit } from './history/local-history'
import { emit, getMainWindow, hasLiveMainWindow, observeForPhone, pushPtyData, reopenMainWindow, shownSession, showSession, wireMainWindow } from './windows/main-window'
import { sessionClosed } from './boot/session-closed'
import { wireImages } from './boot/tool-images-wiring'
import { scopeName, ToolWindowRegistry } from './windows/tool-windows'
import { TOOL_WINDOW_SPECS } from './windows/tool-window-specs'
import { wireSchedules } from './boot/schedule-wiring'
import { wireProjectTools } from './boot/project-tools-wiring'
import { wireRequests } from './boot/request-wiring'
import { reviewFileReader } from './boot/review-file'
import { electronTurnNotices } from './platform/turn-notices'
import { followThemeOnTitleBars } from './windows/window-shared'
import { installAppMenu, refreshAppMenu } from './menu/install-menu'
import { onReviewSignal } from './windows/review-window'
import { fenceViewers } from './windows/viewer-windows'
import { wireViewerWindows } from './windows/wire-viewer-windows'
import { ChangesWatchRegistry } from './changes/changes-watch-registry'
import { TimelineConsumers } from './platform/push-consumers'
import { QuitGate, registerAppLifecycle } from './boot/app-lifecycle'
import type { HandlerContext } from './ipc/handler-context'
import { registerIpcChannels } from './ipc/register-ipc'
import { allHandlers } from './ipc/handlers'
import { wireLocales } from './boot/locale-wiring'

void adoptLoginShellEnv(resolveLoginShellEnv)
keepClaudeProbeAt(join(app.getPath('userData'), 'claude-probe.json'))
const ports = defaultPorts(resolveLoginShellEnv)
const locales = wireLocales(ports, refreshAppMenu)
ports.turnNotices = electronTurnNotices(showSession)
ports.planUsage.recall(ports.planUsageCache?.get()?.usage.modelScoped ?? [])
const nearLimit = wireNearLimit(ports, emit, ports.planUsage)
const analytics = wireAnalytics(ports.analytics)
ports.usage = analytics
const updates = wireUpdates(ports.machine, emit, analytics, {
  automatic: () => ports.settings.getSettings().updateAutomatically !== false,
  onManifest: (manifest) => ports.codexEngine?.releaseManifest?.(manifest)
})
const signedIn = signedInOnce(analytics)
const claudeSignedIn = claudeSignInCounter(analytics, signedIn, { login: claudeLogin, account: claudeAccount })

const changesWatchers = new ChangesWatchers()
const watchRegistry = new ChangesWatchRegistry(changesWatchers, { listSessions: () => manager.listSessions(), emit })
const { terminalManager, terminalWindow } = wireTerminals(ports, { toMain: pushPtyData, runs: (projectId) => smartRuns.list(projectId) })
const toolPorts = toolWindowPorts(ports, { terminal: terminalWindow })
const toolWindows = new ToolWindowRegistry({ ...toolPorts, specs: TOOL_WINDOW_SPECS, emit, raiseMainWindow: () => reopenMainWindow('tool window'), nameOf: scopeName(ports), usage: analytics })

const timelineConsumers = new TimelineConsumers({
  sessionProjectId: (sessionId) => ports.sessionStore.getSession(sessionId)?.projectId,
  resyncCheckpoint: (projectId, files) => void localHistory.resyncCheckpoint(projectId, files)
})

const requests = wireRequests(ports, emit)
const sessionEvents = fanOutSessionEvents({ emit, watchRegistry, nearLimit, toolWindows, requests, usage: new UsageEventTap(analytics, ports.sessionStore, signedIn) })
const agyQuota = limitFeed(ports, 'antigravity')
if (app.isPackaged) showLostWorktrees(ports)
const manager: SessionManager = new SessionManager(
  (e) => {
    sessionEvents(e)
    if (e.type !== 'turn.work') return
    const engine = ports.sessionStore.getSession(e.sessionId)?.engine ?? 'claude'
    if (engine === 'antigravity') void agyQuota?.limits()
    if (engine === 'claude') refreshStaleClaudeCatalog(homedir(), ports.planUsage)
  },
  ports,
  onReviewSignal,
  (projectId, body) => timelineConsumers.push(projectId, body),
  sessionClosed({ toolWindows, watchRegistry })
)
manager.start()
const schedules = wireSchedules({ ports, manager, emit, open: showSession, modelSupported: isSupportedModel })

const smartRuns = new SmartRunManager(
  new SmartRunStore(join(app.getPath('userData'), 'smart-runs.json')),
  {
    emit: (e) => {
      emit(e)
      terminalWindow.smartRunEvent(e)
    },
    getProjectPath: (projectId) => ports.projectStore.getProject(projectId)?.path,
    helperRun: () => manager.helperRun(),
    analyze: analyzeSmartRun,
    steer: steerSmartRun,
    proposeAnswers: proposeStdinAnswers,
    diagnose: diagnoseSmartRunFailure,
    resolveEnv: resolveLoginShellEnv,
    usage: analytics
  }
)
ports.folders = {
  worktreeAdded: (projectId, path, name) => smartRuns.worktreeAdded(projectId, { path, name }),
  worktreeRemoved: (projectId, path, missing) => {
    terminalManager.closeIn(projectId, path)
    return smartRuns.worktreeRemoved(projectId, path, missing)
  },
  projectRemoved: (projectId) => terminalManager.closeIn(projectId)
}
const usageCache = new UsageStatsCache(join(app.getPath('userData'), 'usage-stats-cache.json'), app.getVersion())
const quitGate = new QuitGate()
const rendererGone = (): void => {
  terminalManager.detachWhere((projectId) => !terminalWindow.drawsProject(projectId))
  watchRegistry.releaseAll()
  manager.asides.releaseAll()
}
wireMainWindow({
  onClosed: rendererGone,
  onRendererReload: () => {
    rendererGone()
    analytics.count('renderer.reloaded')
  },
  notifyOnNeedsYouEnabled: () => ports.settings.getSettings().notifyOnNeedsYou,
  sessionTitle: (sessionId) => ports.sessionStore.getSession(sessionId)?.title,
  onWebContents: (wc) => ports.browserHost.embedIn(wc),
  onRendererReady: () => schedules.clock.start(),
  holdClose: () => lifecycle.holdClose(),
  machineEnding: () => lifecycle.machineEnding()
})
wireViewerWindows({
  frames: toolPorts.frames, manager: () => manager,
  sessionCwd: (sessionId) => watchRegistry.sessionCwd(sessionId),
  acquireWatch: (cwd, onDirty) => changesWatchers.acquire(cwd, onDirty),
  noteTurnSettled: (projectId) => localHistory.noteTurnSettled(projectId),
  sessionProjectId: (sessionId) => ports.sessionStore.getSession(sessionId)?.projectId
})

const localHistory = new LocalHistoryCapture({
  watchers: changesWatchers,
  git: defaultLocalHistoryGit(),
  shadowRoot: join(app.getPath('userData'), 'local-history'),
  turnActive: (projectId) => manager.hasActiveTurnInProject(projectId),
  onExternalPoint: (projectId, files) => manager.timeline.onExternalChangePoint(projectId, files)
})

function reconcileLocalHistory(): void {
  for (const p of ports.projectStore.listProjects()) localHistory.start(p.id, p.path)
}

const claudeSignIn = new ClaudeSignInService(() => manager.engine.dropIdle('claude'), probedSignIn, () => manager.claudeSignedIn())
const ctx: HandlerContext = {
  manager,
  phone: wirePhone({ handlers: withPhase3(() => handlers, () => ctx, emit), emit, usage: analytics, observe: observeForPhone, modeOf: (s) => manager.permissionModeOf(s), statusOf: (id) => manager.liveStatus(id), projectOf: (id) => ports.sessionStore.getSession(id)?.projectId, projectOfAgent: (aid) => ports.sessionStore.listSessions().find((s) => s.agentSessionId === aid)?.projectId }),
  sessionStore: ports.sessionStore,
  projectStore: ports.projectStore,
  projectLinkStore: ports.projectLinks!,
  workspaceStore: ports.workspaceStore,
  workspacesChanged: refreshAppMenu,
  groupStore: ports.groupStore,
  settingsStore: ports.settings,
  conversationLimits: ports.conversationLimits,
  staging: ports.staging,
  terminalManager,
  smartRuns,
  schedules: schedules.ipc,
  requests,
  ...wireProjectTools(ports, { emit, shownSession, manager, toolWindows }),
  changes: ports.changes,
  remoteSync: manager.remote,
  updates,
  analytics,
  quit: quitGate,
  watches: watchRegistry,
  timelineConsumers,
  localHistory,
  nearLimit: nearLimit.monitor,
  codexEngine: ports.codexEngine!,
  antigravityEngine: ports.antigravityEngine,
  browser: ports.browser,
  computer: ports.computer,
  chromeExtension: ports.chromeExtension,
  toolWindows,
  dictation: wireDictation(emit, (metric) => analytics.count(metric)),
  emit,
  getMainWindow,
  ...wireImages(ports),
  readReviewFile: reviewFileReader(manager),
  detectAccount: async () => ({ claude: claudeAccount() }),
  claudeSignIn,
  reconcileLocalHistory,
  providers: ports.providers,
  locales,
  preWarmEnabled: process.env.E2E_HEADLESS !== '1',
  ...modelCatalog(ports, {
    claude: () => getSupportedModels(homedir(), ports.planUsage).finally(claudeSignedIn),
    recheckClaude: (only) => refreshClaudeCatalog(homedir(), ports.planUsage, only).finally(claudeSignedIn)
  }),
  contextStats: (filters) => getContextStats(ports.sessionStore, ports.projectStore, filters),
  usageStats: (filters) =>
    usageCache.remember(filters, getUsageStats([ports.sessionStore, ports.projectStore], filters, ports.usageTurns, ports.sideChatSpend)),
  cachedUsageStats: (filters) => usageCache.get(filters)
}

wireEngineEvents(ctx.codexEngine, emit, nearLimit.monitor, manager.projectAdmin)
wireAccounts(ports, claudeEngineAccount(claudeSignIn, probedSignIn, () => {
  forgetClaudeAccount()
  ports.planUsage.forget()
  manager.claudeAccountChanged()
}), nearLimit.monitor, emit)
showFirstClaudeReading(ports.planUsage, manager.planUsageReader, emit)
ctx.codexEngine.remote.onStatus((status) => emit({ type: 'codex.remote', status }))
ports.chromeExtension?.onStatus((status) => emit({ type: 'chromeExtension.status', status }))
ports.antigravityEngine?.sessionRemote?.onStatus((sessionId, status) => emit({ type: 'sync.status', sessionId, status }))
agyQuota?.onLimits((limits) => emit({ type: 'engine.limits', limits }))
for (const engine of externalEngines(ports)) {
  if (engine !== ctx.codexEngine) wireEngineAuthEvents(engine, emit, manager.projectAdmin)
  countEngineAuth(engine, analytics, signedIn, engine.engine)
}
wireMcpRosterEvents(ports.mcpRosters, emit)
const handlers = allHandlers(ctx)
registerIpcChannels(handlers, (msg, senderId) => terminalWindow.input(msg, senderId), fenceViewers(toolWindows), (id) => manager.projectAdmin.trust.sessionTrusted(id))
manager.messages.restoreQueues()

const checkUpdates =
  appChannel() === 'dev'
    ? undefined
    : (): void => {
        reopenMainWindow('check for updates')
        void updates.checkNow()
      }
void app.whenReady().then(() => installAppMenu(() => ports.workspaceStore.listWorkspaces(), checkUpdates)).then(followThemeOnTitleBars)

const lifecycle = registerAppLifecycle({
  quit: quitGate,
  emit,
  quitFacts: () => ({
    ...schedules.quitFacts(),
    processes: terminalManager.busyCount() + smartRuns.liveCount()
  }),
  hasLiveWindow: hasLiveMainWindow,
  preWarmBoot: () => manager.engine.preWarmBoot(),
  ensureProxy: () => ports.providers.ensureProxy(),
  reconcileLocalHistory,
  importSessions: () => manager.projectAdmin.importAllSessions(),
  quitting: (via, running) => analytics.quit(via, running || manager.messages.queuedSessionIds().length > 0),
  installUpdate: () => updates.installOnQuit(),
  restartIntoUpdate: () => updates.restart(),
  shutdown: {
    disposeManager: () => {
      manager.messages.closeForQuit()
      const gone = [...externalEngines(ports).map((e) => e.dispose()), ports.drafts?.saving()].filter((p) => !!p)
      manager.dispose()
      return gone.length ? Promise.all(gone).then(() => undefined) : undefined
    },
    closeAppTools: () => void ports.appTools.close(),
    disposeDiagramValidator: () => ports.diagramValidator.dispose(),
    stopLocalHistory: () => localHistory.stopAll(),
    disposeTerminals: () => terminalManager.disposeAll(),
    disposeSmartRuns: () => smartRuns.disposeAll(),
    flushTimelineGloss: () => ports.timeline.flushGlossWrites?.(),
    shutdownProviders: () => ports.providers.shutdown()
  }
})
