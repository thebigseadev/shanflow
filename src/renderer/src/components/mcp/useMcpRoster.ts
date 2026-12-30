// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type {
  AgentEngine,
  EngineScope,
  McpConfigScope,
  McpRoster,
  McpServerState,
  McpServerStatus,
  McpServerView
} from '@shared/protocol'
import { useStore } from '../../store'
import { getT } from '../../i18n'
import { OPEN_NOTE } from '../dock/terminal/openNote'
import { trace } from '../lib/trace'
import { latestCheck } from './latest-check'
import { mcpInTerminal } from '../signin/claude-terminal'
import { useRowSignIns } from './useRowSignIns'

const log = trace('mcp')
const api = window.api

export interface RowLocal {
  state?: McpServerState
  tools?: number
  testing?: boolean
  signedIn?: boolean
  error?: string
  decided?: boolean
  removed?: boolean
  failed?: boolean | string
  during?: number
}

function keptAcrossRead(local: Record<string, RowLocal>, check: number): Record<string, RowLocal> {
  const kept = (l: RowLocal): RowLocal =>
    l.during === check ? l : { ...(l.decided ? { decided: true } : {}), ...(l.removed ? { removed: true } : {}) }
  return Object.fromEntries(Object.entries(local).map(([name, l]) => [name, kept(l)]))
}

const asStarting = (r: McpRoster, name: string): McpRoster => ({
  ...r,
  servers: r.servers.map((s) => (s.name === name ? { ...s, state: 'starting' } : s))
})

const TESTED: Record<McpServerStatus['status'], McpServerState> = {
  connected: 'connected',
  failed: 'failed',
  'needs-auth': 'needs-auth',
  pending: 'starting',
  disabled: 'disabled'
}

const signedIn = new Set<string>()
const signedInKey = (engine: AgentEngine, name: string): string => `${engine}:${name}`

const scopeOf = (row: McpServerView): McpConfigScope => row.source as McpConfigScope

export function useMcpRoster(projectId: string | undefined, engine: AgentEngine, active: boolean) {
  const [roster, setRoster] = useState<McpRoster | null>(null)
  const [readAt, setReadAt] = useState(0)
  const [reading, setReading] = useState(false)
  const [readFailed, setReadFailed] = useState(false)
  const [local, setLocal] = useState<Record<string, RowLocal>>({})
  const readFor = useRef<string | null>(null)
  const [checks] = useState(latestCheck)
  const scope: EngineScope | undefined = engine === 'claude' || !projectId ? undefined : { engine, projectId }
  const signIns = useRowSignIns(projectId, scope, undefined, { checks, onDone: (name) => signedIn.add(signedInKey(engine, name)), read: () => void read() })

  const patch = (name: string, next: RowLocal | null): void => {
    const during = checks.current()
    if (next?.state) signIns.dropFinished(name)
    setLocal((prev) => {
      const rest = { ...prev }
      if (next) rest[name] = { ...prev[name], ...next, during }
      else delete rest[name]
      return rest
    })
  }

  const read = (): Promise<void> => {
    if (!projectId) return Promise.resolve()
    const ifLatest = checks.start()
    setReading(true)
    return api.mcpRoster(projectId, scope).then(
      ifLatest((r) => {
        setRoster(r)
        setReadAt(Date.now())
        setReading(false)
        setReadFailed(false)
        const check = checks.current()
        signIns.afterRead(check)
        setLocal((prev) => keptAcrossRead(prev, check))
      }),
      ifLatest((err: unknown) => {
        log.warn('roster-failed', { projectId, err: String(err) })
        setReading(false)
        setReadFailed(true)
      })
    )
  }

  const readQuick = (starting?: string): Promise<void> => {
    if (engine !== 'claude' || !projectId) return read()
    let landed = false
    const full = read().then(() => {
      landed = true
    })
    void api.mcpRoster(projectId, scope, 'cached').then(checks.join()((r) => {
      if (landed) return
      setRoster(starting ? asStarting(r, starting) : r)
      if (starting) patch(starting, null)
    }), () => {})
    return full
  }

  useEffect(() => {
    if (!active || !projectId) return
    if (readFor.current !== projectId) {
      readFor.current = projectId
      setLocal({})
      setRoster(null)
    }
    void readQuick()
  }, [projectId, active])

  const rev = useStore((s) => s.mcpRosterRev)
  const pushes = !!roster?.capabilities.pushesStatus
  useEffect(() => {
    if (!pushes || rev === 0 || !projectId) return
    api.mcpRoster(projectId, scope, 'cached').then(checks.join()(setRoster), (err: unknown) => log.warn('roster-push-read-failed', { projectId, err: String(err) }))
  }, [rev, pushes, projectId])

  const deps: RowDeps = { projectId: projectId ?? '', scope, engine, local, patch, read }

  const rowLocal = (row: McpServerView): RowLocal => ({
    ...(signedIn.has(signedInKey(engine, row.name)) ? { signedIn: true } : {}),
    ...local[row.name]
  })

  return {
    roster,
    readAt,
    reading,
    readFailed,
    read,
    saved: (name: string) => readQuick(name),
    rowLocal,
    signIns,
    ...writeActions(deps),
    ...signOutActions(deps)
  }
}

interface RowDeps {
  projectId: string
  scope: EngineScope | undefined
  engine: AgentEngine
  local: Record<string, RowLocal>
  patch: (name: string, next: RowLocal | null) => void
  read: () => Promise<void>
}

function writeActions({ projectId, scope, engine, local, patch, read }: RowDeps) {
  const writeFailed = (name: string) => (err: unknown) => {
    log.error('write-failed', { name, err: String(err) })
    patch(name, { failed: true })
  }
  const toggle = (row: McpServerView, on: boolean): void => {
    log('toggle', { name: row.name, enabled: on })
    const was = local[row.name]
    patch(row.name, { state: on ? 'not-running' : 'disabled', decided: on, failed: false })
    api.setProjectMcpServerEnabled(projectId, row.name, on, scope).catch((err: unknown) => {
      patch(row.name, null)
      patch(row.name, { ...was, failed: true })
      log.error('write-failed', { name: row.name, err: String(err) })
    })
  }
  const test = (row: McpServerView): void => {
    log('test', { name: row.name })
    patch(row.name, { testing: true })
    api.testMcpServer(projectId, scopeOf(row), row.name).then((res) =>
      patch(row.name, { testing: false, state: TESTED[res.status], tools: res.tools?.length ?? 0, error: res.error ?? '' })
    )
  }
  const decide = (row: McpServerView, approved: boolean): void => {
    log('approval', { name: row.name, approved })
    api.setMcpServerApproval(projectId, row.name, approved).then(() => {
      patch(row.name, { decided: approved, failed: false })
      void read()
    }, writeFailed(row.name))
  }
  const remove = (row: McpServerView): void => {
    log('remove', { name: row.name, scope: row.source, engine })
    const removed = engine === 'claude' ? api.removeMcpServer(projectId, scopeOf(row), row.name) : api.removeEngineMcpServer(engine, row.name)
    removed.then(() => {
      patch(row.name, { removed: true, failed: false })
      void read()
    }, writeFailed(row.name))
  }
  return { toggle, test, decide, remove }
}

function signOutActions({ projectId, engine, patch, read }: RowDeps) {
  const signOut = (row: McpServerView): void => {
    log('sign-out', { name: row.name })
    const signedOut = (): void => {
      signedIn.delete(signedInKey(engine, row.name))
      patch(row.name, { state: 'needs-auth', failed: false })
    }
    api.signOutMcpServer(projectId, row.name).then(async (out) => {
      if (out.kind === 'failed') return patch(row.name, { failed: true })
      if (out.kind !== 'use-terminal') return signedOut()
      const end = await mcpInTerminal(projectId, row.name, 'logout')
      if ('unopened' in end) return patch(row.name, { failed: getT()(OPEN_NOTE[end.unopened]) })
      if (end.status === 'needs-auth') signedOut()
      return read()
    })
  }
  return { signOut }
}

export type McpRosterState = ReturnType<typeof useMcpRoster>
