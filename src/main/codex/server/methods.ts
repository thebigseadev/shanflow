// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClientRequest } from './protocol/ClientRequest'
import type { InitializeResponse } from './protocol/InitializeResponse'
import type { ServerNotification } from './protocol/ServerNotification'
import type { ServerRequest } from './protocol/ServerRequest'
import type { AppsListResponse } from './protocol/v2/AppsListResponse'
import type { ConfigReadResponse } from './protocol/v2/ConfigReadResponse'
import type { ConfigWriteResponse } from './protocol/v2/ConfigWriteResponse'
import type { ExternalAgentConfigImportHistoriesReadResponse } from './protocol/v2/ExternalAgentConfigImportHistoriesReadResponse'
import type { ExternalAgentConfigImportResponse } from './protocol/v2/ExternalAgentConfigImportResponse'
import type { GetAccountRateLimitsResponse } from './protocol/v2/GetAccountRateLimitsResponse'
import type { GetAccountResponse } from './protocol/v2/GetAccountResponse'
import type { CancelLoginAccountResponse } from './protocol/v2/CancelLoginAccountResponse'
import type { LoginAccountResponse } from './protocol/v2/LoginAccountResponse'
import type { LogoutAccountResponse } from './protocol/v2/LogoutAccountResponse'
import type { ListMcpServerStatusResponse } from './protocol/v2/ListMcpServerStatusResponse'
import type { McpServerOauthLoginResponse } from './protocol/v2/McpServerOauthLoginResponse'
import type { McpServerRefreshResponse } from './protocol/v2/McpServerRefreshResponse'
import type { HooksListResponse } from './protocol/v2/HooksListResponse'
import type { ModelListResponse } from './protocol/v2/ModelListResponse'
import type { PluginInstallResponse } from './protocol/v2/PluginInstallResponse'
import type { PluginInstalledResponse } from './protocol/v2/PluginInstalledResponse'
import type { PluginListResponse } from './protocol/v2/PluginListResponse'
import type { PluginReadResponse } from './protocol/v2/PluginReadResponse'
import type { PluginUninstallResponse } from './protocol/v2/PluginUninstallResponse'
import type { SkillsConfigWriteResponse } from './protocol/v2/SkillsConfigWriteResponse'
import type { SkillsListResponse } from './protocol/v2/SkillsListResponse'
import type { ThreadApproveGuardianDeniedActionResponse } from './protocol/v2/ThreadApproveGuardianDeniedActionResponse'
import type { ThreadArchiveResponse } from './protocol/v2/ThreadArchiveResponse'
import type { ThreadCompactStartResponse } from './protocol/v2/ThreadCompactStartResponse'
import type { ThreadDeleteResponse } from './protocol/v2/ThreadDeleteResponse'
import type { ThreadForkResponse } from './protocol/v2/ThreadForkResponse'
import type { ThreadInjectItemsResponse } from './protocol/v2/ThreadInjectItemsResponse'
import type { ThreadListResponse } from './protocol/v2/ThreadListResponse'
import type { ThreadReadResponse } from './protocol/v2/ThreadReadResponse'
import type { ThreadResumeResponse } from './protocol/v2/ThreadResumeResponse'
import type { ThreadRevertResponse } from './protocol/v2/ThreadRevertResponse'
import type { ThreadSetNameResponse } from './protocol/v2/ThreadSetNameResponse'
import type { ThreadStartResponse } from './protocol/v2/ThreadStartResponse'
import type { ThreadTurnsListResponse } from './protocol/v2/ThreadTurnsListResponse'
import type { ThreadUnarchiveResponse } from './protocol/v2/ThreadUnarchiveResponse'
import type { ThreadUnsubscribeResponse } from './protocol/v2/ThreadUnsubscribeResponse'
import type { TurnInterruptResponse } from './protocol/v2/TurnInterruptResponse'
import type { TurnStartResponse } from './protocol/v2/TurnStartResponse'
import type { TurnSteerResponse } from './protocol/v2/TurnSteerResponse'

export type ClientMethod = ClientRequest['method']
export type ParamsOf<M extends ClientMethod> = Extract<ClientRequest, { method: M }>['params']

interface McpResponseMap {
  'mcpServerStatus/list': ListMcpServerStatusResponse
  'config/mcpServer/reload': McpServerRefreshResponse
  'config/value/write': ConfigWriteResponse
  'mcpServer/oauth/login': McpServerOauthLoginResponse
  'app/list': AppsListResponse
}

interface SkillsResponseMap {
  'skills/list': SkillsListResponse
  'skills/config/write': SkillsConfigWriteResponse
}

interface PluginsResponseMap {
  'plugin/list': PluginListResponse
  'plugin/installed': PluginInstalledResponse
  'plugin/read': PluginReadResponse
  'plugin/install': PluginInstallResponse
  'plugin/uninstall': PluginUninstallResponse
  'hooks/list': HooksListResponse
}

interface AccountResponseMap {
  'account/read': GetAccountResponse
  'account/login/start': LoginAccountResponse
  'account/login/cancel': CancelLoginAccountResponse
  'account/logout': LogoutAccountResponse
  'account/rateLimits/read': GetAccountRateLimitsResponse
}

export interface ResponseMap extends McpResponseMap, SkillsResponseMap, PluginsResponseMap, AccountResponseMap {
  'initialize': InitializeResponse
  'config/read': ConfigReadResponse
  'model/list': ModelListResponse
  'thread/start': ThreadStartResponse
  'thread/resume': ThreadResumeResponse
  'thread/read': ThreadReadResponse
  'thread/turns/list': ThreadTurnsListResponse
  'thread/archive': ThreadArchiveResponse
  'thread/unarchive': ThreadUnarchiveResponse
  'thread/delete': ThreadDeleteResponse
  'thread/name/set': ThreadSetNameResponse
  'thread/approveGuardianDeniedAction': ThreadApproveGuardianDeniedActionResponse
  'thread/unsubscribe': ThreadUnsubscribeResponse
  'thread/compact/start': ThreadCompactStartResponse
  'thread/fork': ThreadForkResponse
  'thread/inject_items': ThreadInjectItemsResponse
  'thread/revert': ThreadRevertResponse
  'thread/list': ThreadListResponse
  'externalAgentConfig/import': ExternalAgentConfigImportResponse
  'externalAgentConfig/import/readHistories': ExternalAgentConfigImportHistoriesReadResponse
  'turn/start': TurnStartResponse
  'turn/interrupt': TurnInterruptResponse
  'turn/steer': TurnSteerResponse
}

export type M1Method = keyof ResponseMap & ClientMethod
export type NotificationMethod = ServerNotification['method']
export type NotificationOf<M extends NotificationMethod> = Extract<ServerNotification, { method: M }>
export type ServerRequestMethod = ServerRequest['method']
