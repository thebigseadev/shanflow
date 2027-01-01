// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from './agent-event'
import type { AgentsApi } from './agents'
import type { AnalyticsApi } from './analytics'
import type { AsidesApi } from './asides'
import type { BoardApi } from './board'
import type { BrowserApi, ChromeExtensionApi } from './browser'
import type { ComputerUseApi } from './computer-use'
import type { BrowserAnnotateApi } from './browser-annotate'
import type { BrowserMenuApi } from './browser-menu'
import type { ChangesApi, ReviewApi, VcsApi } from './changes'
import type { CommandsApi } from './commands'
import type { DictationApi } from './dictation'
import type { ComposerApi } from './composer'
import type { NearLimitApi } from './cost'
import type { EngineApi } from './engines'
import type { QuitProcess, UpdateApi } from './app-release'
import type { FileViewerApi } from './file-viewer'
import type { McpApi } from './mcp-wire'
import type { ElicitationApi } from './mcp-elicitation'
import type { MessagingApi } from './messaging'
import type { NestingApi } from './nesting'
import type { ScheduleApi } from './schedule'
import type { GroupApi, WorkspaceApi } from './organization'
import type { OsApi } from './os'
import type { PluginsApi } from './plugins'
import type { ProjectApi, ProjectConfigApi } from './project-config'
import type { ClaudeRulesApi } from './claude-rules'
import type { ConversationLimitsApi } from './conversation-limits'
import type { ProjectLinkApi } from './project-links'
import type { RemoteSyncApi } from './remote-sync'
import type { RequestsApi } from './requests'
import type { PhoneApi } from './phone'
import type { ImageApi, PinApi, SessionApi } from './session-api'
import type { SearchApi } from './search'
import type { SessionMapApi } from './session-map'
import type { SessionToolsApi } from './session-tools'
import type { TurnApi } from './session-options'
import type { ProviderApi, SettingsApi } from './settings'
import type { SmartRunApi, TerminalApi } from './terminal'
import type { TasksWindowApi } from './tasks-window'
import type { TimeMachineApi } from './time-machine'
import type { ToolWindowsApi } from './tool-windows'
import type { UsageAnalyticsApi } from './usage-metrics'
import type { WorktreeApi } from './worktree-api'

export type Platform = 'darwin' | 'win32' | 'linux'

export interface CoreApi {
  readonly platform: Platform
  readonly homeDir: string
  readonly folderQuestion: boolean
  pathForFile(file: File): string

  rendererReady(page: string): Promise<void>
  windowFailed(page: string): Promise<{ working: boolean }>

  confirmQuit(action: 'quit' | 'compact-then-quit'): Promise<void>
  dismissQuit(): Promise<void>
  quitProcesses(): Promise<QuitProcess[]>

  popupAppMenu(at?: { x: number; y: number }): Promise<void>

  onEvent(handler: (event: AgentEvent) => void): () => void

  onMenuCommand(handler: (id: string) => void): () => void
}

export interface Api
  extends CoreApi,
    UpdateApi,
    UsageAnalyticsApi,
    ProjectApi,
    ProjectLinkApi,
    SessionApi,
    PinApi,
    ImageApi,
    SearchApi,
    SessionToolsApi,
    AnalyticsApi,
    WorktreeApi,
    GroupApi,
    WorkspaceApi,
    TurnApi,
    MessagingApi,
    NestingApi,
    ScheduleApi,
    BoardApi,
    SessionMapApi,
    RequestsApi,
    ComposerApi,
    AsidesApi,
    ChangesApi,
    VcsApi,
    ReviewApi,
    SettingsApi,
    ProviderApi,
    ProjectConfigApi,
    ClaudeRulesApi,
    ConversationLimitsApi,
    McpApi,
    PluginsApi,
    ElicitationApi,
    OsApi,
    FileViewerApi,
    TimeMachineApi,
    TerminalApi,
    SmartRunApi,
    CommandsApi,
    RemoteSyncApi,
    PhoneApi,
    AgentsApi,
    NearLimitApi,
    EngineApi,
    BrowserApi,
    ChromeExtensionApi,
    ComputerUseApi,
    DictationApi,
    BrowserMenuApi,
    BrowserAnnotateApi,
    ToolWindowsApi,
    TasksWindowApi {}
