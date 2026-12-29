// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { AgentEngine, McpConfigScope, McpRoster, McpServerState, McpServerStatus, McpServerView } from '@shared/protocol'
import { capsOf } from '@shared/engines'
import { activeCaps } from '../../store/context-window'
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import { trace } from '../lib/trace'
import { isOwn } from '../mcp/McpServerState'
import { PLAYGROUND_ID } from '../../store/playground'

const log = trace('composer')
const NONE: string[] = []

export type McpHealth = 'ok' | 'fail' | 'auth' | 'pending' | 'next' | 'checking'
export type SessionServer = McpServerView

const HEALTH: Partial<Record<McpServerState, McpHealth>> = {
  connected: 'ok',
  failed: 'fail',
  'needs-auth': 'auth',
  starting: 'checking'
}

export interface NewView {
  projectId: string
  engine: AgentEngine
}

function useRoster(open: boolean, projectId: string | undefined, sessionId: string | null, atStart: boolean) {
  const [roster, setRoster] = useState<McpRoster | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setRoster(null)
    setFailed(false)
  }, [projectId, sessionId, atStart])
  useEffect(() => {
    if (!open || !projectId || projectId === PLAYGROUND_ID || (!atStart && !sessionId)) return
    let stale = false
    const scope = atStart ? undefined : sessionId ?? undefined
    window.api.mcpRoster(projectId, scope, 'cached').then(
      (read) => {
        if (!stale) {
          setRoster(read)
          setFailed(false)
        }
      },
      (err: unknown) => {
        log.warn('mcp-roster-failed', { projectId, err: String(err) })
        if (!stale) setFailed(true)
      }
    )
    return () => {
      stale = true
    }
  }, [open, projectId, sessionId, atStart])
  return { roster, failed }
}

export function useSessionMcp(open: boolean, newView?: NewView) {
  const activeId = useStore((s) => s.activeId)
  const atStart = newView?.engine === 'claude'
  const newProjectId = atStart ? newView.projectId : undefined
  const mcp = useStore((s) => activeCaps(s).mcp)
  const ownsRoster = mcp === 'engine' || (newView !== undefined && capsOf(newView.engine).mcp === 'engine')
  const mcpNone = (newView ? capsOf(newView.engine).mcp : mcp) === 'none'
  const projectId = useStore((s) => newProjectId ?? s.sessions.find((x) => x.id === s.activeId)?.projectId)
  const disabled = useStore((s) =>
    newProjectId
      ? s.newCaps?.projectId === newProjectId
        ? s.newCaps.mcpOff
        : undefined
      : s.sessions.find((x) => x.id === s.activeId)?.options?.mcpOff
  ) ?? NONE
  const running = useStore((s) => turnRunning(s, s.activeId))
  const setSessionOption = useStore((s) => s.setSessionOption)
  const setNewCaps = useStore((s) => s.setNewCaps)
  const openMcp = useStore((s) => s.openMcp)
  const read = useRoster(open && !ownsRoster && !mcpNone, projectId, activeId, !!atStart)
  const servers = read.roster?.servers.filter((row) => row.source !== 'agent') ?? []
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [tested, setTested] = useState<Record<string, McpServerStatus>>({})
  const [testing, setTesting] = useState<string | null>(null)
  useEffect(() => setPending(new Set()), [activeId])
  useEffect(() => {
    if (running) setPending(new Set())
  }, [running])

  const off = new Set(disabled)
  const isOn = (s: SessionServer): boolean =>
    !off.has(s.name) && s.disabledBy !== 'project' && s.state !== 'pending-approval' && s.state !== 'rejected'
  const health = (s: SessionServer): McpHealth | undefined => {
    if (!isOn(s)) return undefined
    if (atStart || pending.has(s.name)) return 'pending'
    const status = tested[s.name]?.status
    if (status === 'connected') return 'ok'
    if (status === 'failed') return 'fail'
    if (status === 'needs-auth') return 'auth'
    if (status === 'pending') return 'checking'
    if (s.state === 'not-running' || s.state === 'unknown') return read.roster?.freshness === 'config-only' ? 'checking' : 'next'
    return HEALTH[s.state] ?? 'checking'
  }

  const writeOff = (names: string[], on: boolean): void => {
    const next = on ? disabled.filter((n) => !names.includes(n)) : [...new Set([...disabled, ...names])]
    if (atStart) setNewCaps(newProjectId!, { mcpOff: next })
    else if (activeId) setSessionOption(activeId, { mcpOff: next.length ? next : null })
  }
  const mark = (names: string[], on: boolean): void => setPending((prev) => {
    const next = new Set(prev)
    for (const name of names) on ? next.add(name) : next.delete(name)
    return next
  })
  const testConnection = (s: SessionServer): void => {
    if (!projectId || !isOwn(s)) return
    setTesting(s.name)
    const result = activeId ? window.api.reconnectMcpServer(activeId, s.name) : Promise.resolve(null)
    result.then((status) => status ?? window.api.testMcpServer(projectId, s.source as McpConfigScope, s.name)).then((status) => {
      setTested((prev) => ({ ...prev, [s.name]: status }))
      mark([s.name], false)
      setTesting((cur) => cur === s.name ? null : cur)
    })
  }

  return {
    activeId,
    atStart,
    ownsRoster,
    servers,
    off,
    on: servers.filter(isOn).length,
    failed: servers.filter((s) => health(s) === 'fail').length,
    waiting: servers.filter((s) => s.state === 'pending-approval').length,
    health,
    reason: (s: SessionServer): string | undefined => tested[s.name]?.error ?? s.error,
    tools: (s: SessionServer): string[] | undefined => tested[s.name]?.tools?.map((t) => t.name) ?? s.tools.map((t) => t.name),
    testing,
    testConnection,
    toggle: (name: string): void => {
      const wasOff = off.has(name)
      if (!atStart) mark([name], wasOff)
      writeOff([name], wasOff)
    },
    setMany: (names: string[], next: boolean): void => {
      if (!atStart) mark(next ? names.filter((n) => off.has(n)) : names, next)
      writeOff(names, next)
    },
    readFailed: read.failed,
    openManager: (focus?: string): void =>
      openMcp(activeId ? { mode: 'roster', sessionId: activeId, ...(focus ? { focus } : {}) } : undefined)
  }
}

export type SessionMcp = ReturnType<typeof useSessionMcp>
