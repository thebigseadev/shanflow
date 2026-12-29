// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { EngineScope, McpAuthOutcome, McpServerState, McpServerView } from '@shared/protocol'
import { useStore } from '../../store'
import { getT } from '../../i18n'
import { trace } from '../lib/trace'
import type { LatestCheck } from './latest-check'
import { OPEN_NOTE } from '../dock/terminal/openNote'
import { mcpInTerminal } from '../signin/claude-terminal'
import { signInInAgy } from '../signin/agy-mcp-sign-in'
import { signInReason, type SignInFailed } from './sign-in-reason'

const log = trace('mcp')

export type SignInLocal = 'waiting' | 'done' | 'new-sessions' | { failed: SignInFailed }

interface Held {
  is: SignInLocal
  during: number | undefined
}

interface SignInList {
  checks: LatestCheck
  onDone: (name: string) => void
  read: () => void
}

export type SignInShow =
  | { kind: 'needs'; retry: boolean; tip?: string }
  | { kind: 'waiting' }
  | { kind: 'new-sessions' }
  | { kind: 'done' }

const failedTip = (out: SignInFailed): string => {
  const t = getT()
  const reason = signInReason(out)
  return reason ? `${t('settings.mcp.signin.didntFinish')} ${reason}` : t('settings.mcp.signin.didntFinish')
}

export function signInShow(state: McpServerState, local: SignInLocal | undefined): SignInShow | null {
  if (local === 'waiting') return { kind: 'waiting' }
  if (local === 'done') return { kind: 'done' }
  if (local === 'new-sessions' && state !== 'connected') return { kind: 'new-sessions' }
  if (state !== 'needs-auth') return null
  return typeof local === 'object' && 'failed' in local ? { kind: 'needs', retry: true, tip: failedTip(local.failed) } : { kind: 'needs', retry: false }
}

const afterOutcome = (out: McpAuthOutcome): SignInLocal | null =>
  out.kind === 'signed-in' ? (out.newSessionsOnly ? 'new-sessions' : 'done') : out.kind === 'failed' ? { failed: out } : null

function terminalSession(projectId: string, sessionId: string | undefined): string | undefined {
  const s = useStore.getState()
  const id = sessionId ?? s.activeId
  return s.sessions.find((x) => x.id === id)?.projectId === projectId ? (id ?? undefined) : undefined
}

const keyOf = (owner: string, name: string): string => `${owner}\n${name}`

export function useRowSignIns(projectId: string | undefined, scope: EngineScope | undefined, sessionId?: string, list?: SignInList) {
  const [local, setLocal] = useState<Record<string, Held>>({})
  const [viaTerminal, setViaTerminal] = useState<ReadonlySet<string>>(new Set())
  const owner = sessionId ?? ''
  const mine = (key: string): boolean => key.startsWith(`${owner}\n`)
  const put = (key: string, next: SignInLocal | null): void => {
    const during = list?.checks.current()
    setLocal((prev) => {
      const rest = { ...prev }
      if (next) rest[key] = { is: next, during }
      else delete rest[key]
      return rest
    })
  }

  const inTerminal = async (project: string, name: string, key: string): Promise<void> => {
    setViaTerminal((prev) => new Set(prev).add(key))
    const end = await mcpInTerminal(project, name, 'login', () => put(key, 'waiting'))
    if ('unopened' in end) return put(key, { failed: { kind: 'failed', error: getT()(OPEN_NOTE[end.unopened]) } })
    const signedIn = end.status === 'connected'
    if (signedIn) list?.onDone(name)
    put(key, signedIn ? 'done' : null)
    list?.read()
  }

  const start = (row: McpServerView): void => {
    if (!projectId) return
    log('sign-in', { name: row.name })
    const key = keyOf(owner, row.name)
    put(key, 'waiting')
    window.api.signInMcpServer(projectId, row.name, scope).then(
      (out) => {
        if (out.kind === 'signed-in') list?.onDone(row.name)
        if (out.kind === 'use-terminal') void inTerminal(projectId, row.name, key)
        else put(key, afterOutcome(out))
      },
      (err: unknown) => put(key, { failed: { kind: 'failed', error: err instanceof Error ? err.message : String(err) } })
    )
  }

  return {
    show: (row: McpServerView): SignInShow | null => signInShow(row.state, local[keyOf(owner, row.name)]?.is),
    viaTerminal: (name: string): boolean => viaTerminal.has(keyOf(owner, name)),
    start,
    inAgy: (): void => {
      const at = (projectId && terminalSession(projectId, sessionId)) ?? scope
      if (at !== undefined) void signInInAgy(at)
    },
    dropFinished: (name: string): void =>
      setLocal((prev) => Object.fromEntries(Object.entries(prev).filter(([key, l]) => key !== keyOf(owner, name) || l.is === 'waiting'))),
    afterRead: (check: number): void =>
      setLocal((prev) => Object.fromEntries(Object.entries(prev).filter(([key, l]) => !mine(key) || l.is === 'new-sessions' || l.during === check))),
    reported: (rows: readonly McpServerView[]): void =>
      setLocal((prev) => {
        const ended = rows.filter((r) => r.state !== 'needs-auth' && prev[keyOf(owner, r.name)]?.is === 'waiting').map((r) => keyOf(owner, r.name))
        return ended.length ? Object.fromEntries(Object.entries(prev).filter(([key]) => !ended.includes(key))) : prev
      })
  }
}

export type RowSignIns = ReturnType<typeof useRowSignIns>
