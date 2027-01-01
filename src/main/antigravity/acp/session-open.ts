// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerSpec } from '../step-types'
import type { AcpConversation } from './record'
import type { AgyProfile } from './agy-profile'
import { stdioCommands, toAcpMcpServers, type McpWireOptions } from './mcp-servers'
import { ModeTable } from './modes'
import type { AcpConnection } from './wire/connection'
import { isInternalError, isResourceNotFound } from './wire/rpc-error'
import type { NewSessionParams, SessionState } from './wire/types'

export interface SessionSettings {
  model?: string | undefined
  thoughtLevel?: string | undefined
  defaultModel?: string | undefined
}

export interface OpenRequest {
  cwd: string
  dirs: string[]
  specs: McpServerSpec[]
  where: McpWireOptions['where']
  settings: SessionSettings
  guidance?: string | undefined
  mapAdvice?: string | undefined
  compactAt?: number | undefined
  compactDefault?: boolean | undefined
  signal?: AbortSignal | undefined
  mark?: ((phase: string) => void) | undefined
}

export interface OpenedAcpSession {
  acpSessionId: string
  modes: ModeTable
  skippedHttp: string[]
  mcpCommands: string[]
  resumed: boolean
  renewed?: true | undefined
  tier?: string | undefined
}

export function tierOf(state: Pick<SessionState, '_meta'> | undefined): string | undefined {
  const name = state?._meta?.antigravity?.tier?.name?.trim()
  return name ? name.replace(/^Google\s+/, '') : undefined
}

export const takesDirectories = (conn: Pick<AcpConnection, 'caps'>): boolean => !!conn.caps.sessionCapabilities?.additionalDirectories

export function sessionParams(conn: Pick<AcpConnection, 'caps'>, profile: AgyProfile, req: OpenRequest): { params: NewSessionParams; skippedHttp: string[]; mcpCommands: string[] } {
  const { servers, skippedHttp } = toAcpMcpServers(req.specs, { http: profile.mcpHttp, where: req.where })
  const append = [req.guidance, req.mapAdvice].filter(Boolean).join('\n\n')
  const params: NewSessionParams = {
    cwd: req.cwd,
    mcpServers: servers,
    ...(req.dirs.length && takesDirectories(conn) ? { additionalDirectories: req.dirs } : {}),
    ...(append ? { _meta: { antigravity: { systemPrompt: { append } } } } : {})
  }
  return { params, skippedHttp, mcpCommands: stdioCommands(servers) }
}

export async function openAcpSession(conn: AcpConnection, profile: AgyProfile, conv: Pick<AcpConversation, 'meta' | 'steps'> | undefined, req: OpenRequest): Promise<OpenedAcpSession> {
  const { params, skippedHttp, mcpCommands } = sessionParams(conn, profile, req)
  const found = await resumeStored(conn, profile, { ...params, sessionId: conv?.meta?.acpSessionId }, req.signal)
  const stored = found === 'unknown' ? undefined : found
  const renewed = found === 'unknown' && !!conv?.steps.length && conv.meta?.pendingCarry === undefined
  const fresh = stored ? undefined : await conn.request<SessionState & { sessionId: string }>('session/new', params, req.signal)
  const state = stored?.state ?? fresh
  const acpSessionId = stored?.sessionId ?? fresh?.sessionId ?? ''
  const modes = new ModeTable(profile, state ?? {})
  await applySettings(conn, acpSessionId, modes, req)
  return { acpSessionId, modes, skippedHttp, mcpCommands, resumed: stored !== undefined, ...(renewed ? { renewed } : {}), tier: tierOf(state) }
}

export async function applySettings(conn: AcpConnection, sessionId: string, modes: ModeTable, req: Pick<OpenRequest, 'settings' | 'signal'>): Promise<void> {
  await modes.configure(conn, sessionId, ['model', req.settings.model ?? req.settings.defaultModel], req.signal)
  await modes.configure(conn, sessionId, ['thought_level', req.settings.thoughtLevel], req.signal)
  await modes.askFirst(conn, sessionId, req.signal)
}

interface StoredSession {
  sessionId: string
  state: SessionState
}

async function resumeStored(conn: AcpConnection, profile: AgyProfile, stored: NewSessionParams & { sessionId: string | undefined }, signal: AbortSignal | undefined): Promise<StoredSession | 'unknown' | undefined> {
  const { sessionId } = stored
  if (!sessionId || profile.resume === 'none') return undefined
  try {
    if (profile.resume === 'load') return { sessionId, state: await load(conn, stored, signal) }
    try {
      return { sessionId, state: await conn.request<SessionState>('session/resume', stored, signal) }
    } catch (err) {
      if (!isInternalError(err) || !conn.caps.loadSession) throw err
      return { sessionId, state: await load(conn, stored, signal) }
    }
  } catch (err) {
    if (isResourceNotFound(err)) return 'unknown'
    throw err
  }
}

async function load(conn: AcpConnection, stored: NewSessionParams & { sessionId: string | undefined }, signal: AbortSignal | undefined): Promise<SessionState> {
  conn.gateUpdates(false)
  try {
    return await conn.request<SessionState>('session/load', stored, signal)
  } finally {
    conn.gateUpdates(true)
  }
}
