// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserWindow, WebContents } from 'electron'
import type { ToolImages } from '../history/tool-images'
import type { ExtensionBrowserNames } from '../browser/chrome/browser-names'
import type {
  AccountFacts,
  AgentEvent,
  Api,
  ClaudeLogin,
  ClaudeSignIn,
  ClaudeSignInOutcome,
  UsageDimValue,
  CommandName,
  ContextFilters,
  ContextStats,
  FileContent,
  ScheduleAnswer,
  SupportedModel,
  UsageFilters,
  UsageStats
} from '@shared/protocol'
import type { SessionManager } from '../session/session-manager'
import type { RemoteSyncRouter } from '../session/remote-sync/remote-sync-router'
import type { NearLimitMonitor } from '../session/plan/near-limit-monitor'
import type {
  SessionStore,
  ProjectStore,
  ProjectLinkStore,
  WorkspaceStore,
  GroupStore,
  SettingsStore,
  StagingService,
  CodexEnginePort,
  ExternalEnginePort,
  BrowserPort,
  ChromeExtension,
  ComputerDesktop,
  ConversationLimitsService
} from '../ports'
import type { TerminalManager } from '../terminal/terminal-manager'
import type { ClaudeTerminalRun, PtyCommand } from '../ports'
import type { ChangesService } from '../ports/changes-service'
import type { SmartRunManager } from '../smart-run/smart-run-manager'
import type { AppUpdates } from '../boot/update-wiring'
import type { AnalyticsService } from '../analytics/analytics-service'
import type { ChangesWatchRegistry } from '../changes/changes-watch-registry'
import type { TimelineConsumers } from '../platform/push-consumers'
import type { LocalHistoryCapture } from '../history/local-history'
import type { QuitGate } from '../boot/app-lifecycle'
import type { ScheduleService } from '../schedule/schedule-service'
import type { BoardService } from '../board/board-service'
import type { SessionMapService } from '../session-map/session-map-service'
import type { RequestWiring } from '../boot/request-wiring'
import type { ShownSession } from '../windows/shown-session'
import type { ToolWindowRegistry } from '../windows/tool-windows'
import type { ProviderManager } from '../provider/manager'
import type { LocaleService } from '../i18n/locale-service'
import type { PhoneService } from '../phone-service'
import type { Dictation } from '../dictation/wiring'

export interface ScheduleIpc
  extends Pick<ScheduleService, 'list' | 'save' | 'delete' | 'setEnabled' | 'runNow' | 'removeForProjects'> {
  answerProposal(requestId: string, answer: ScheduleAnswer): void
}

export type HandlerMap = {
  [K in CommandName]: (
    ...args: [...Parameters<Api[K]>, sender?: WebContents]
  ) => Awaited<ReturnType<Api[K]>> | Promise<Awaited<ReturnType<Api[K]>>>
}

export type HandlersFor<K extends CommandName> = Pick<HandlerMap, K>

interface ProjectTools {
  board: Pick<BoardService, 'get' | 'history' | 'images' | 'apply'>
  sessionMap: Pick<SessionMapService, 'open' | 'counts' | 'apply' | 'undo' | 'messages' | 'saveView'>
}

export interface HandlerContext extends ProjectTools {
  manager: SessionManager
  sessionStore: SessionStore
  projectStore: ProjectStore
  projectLinkStore: ProjectLinkStore
  workspaceStore: WorkspaceStore
  workspacesChanged?: () => void
  groupStore: GroupStore
  settingsStore: SettingsStore
  conversationLimits: ConversationLimitsService
  staging: StagingService
  terminalManager: TerminalManager
  smartRuns: SmartRunManager
  schedules: ScheduleIpc
  changes: Pick<ChangesService, 'listBranches' | 'commitsNamed'>
  requests: Omit<RequestWiring, 'tap'>
  shownSession: ShownSession
  remoteSync: Pick<RemoteSyncRouter, 'start' | 'stop' | 'status'>
  updates: AppUpdates
  analytics: AnalyticsService
  quit: QuitGate
  watches: ChangesWatchRegistry
  timelineConsumers: TimelineConsumers
  localHistory: LocalHistoryCapture
  nearLimit: NearLimitMonitor
  codexEngine: CodexEnginePort
  antigravityEngine?: ExternalEnginePort | undefined
  browser: BrowserPort
  computer?: ComputerDesktop | undefined
  chromeExtension?: ChromeExtension | undefined
  toolWindows: ToolWindowRegistry
  dictation: Dictation
  providers: ProviderManager
  phone: Pick<PhoneService, 'status' | 'setEnabled' | 'startPairing' | 'cancelPairing' | 'approvePairing' | 'denyPairing' | 'removeDevice' | 'setDeviceAlerts' | 'setSharing' | 'observe'>
  locales: Pick<LocaleService, 'locale' | 'languageSaved'>
  preWarmEnabled: boolean
  emit(event: AgentEvent): void
  getMainWindow(): BrowserWindow | null
  readImageData(path: string): string | null
  toolImages: ToolImages
  extBrowsers: ExtensionBrowserNames
  readReviewFile(sessionId: string, relPath: string): Promise<FileContent>
  detectAccount(): Promise<AccountFacts>
  reconcileLocalHistory(): void
  supportedModels(): Promise<SupportedModel[]>
  recheckClaudeModels(only?: 'outdated'): Promise<SupportedModel[]>
  claudeAuth(): Promise<ClaudeLogin>
  claudeSignIn: ClaudeSignInPort
  contextStats(filters?: ContextFilters): Promise<ContextStats>
  usageStats(filters?: UsageFilters): Promise<UsageStats>
  cachedUsageStats(filters?: UsageFilters): UsageStats | null
}

export interface ClaudeSignInPort {
  status(recheck?: 'read'): Promise<ClaudeSignIn | null>
  signOut(): Promise<boolean>
  startConsole(): Promise<ClaudeSignInOutcome>
  link(): string | null
  submitCode(code: string): void
  cancel(): void
  terminalCommand(run: ClaudeTerminalRun): PtyCommand
  isSignInPage(url: string): boolean
  terminalEnded(end: { code: number | null; closed: boolean; text: () => string }): UsageDimValue<'why'> | null
}
