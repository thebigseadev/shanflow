// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from './store'
import { sessionStatus } from './store/session-status'
import { overlayAbove } from './store/surface-ladder'
import { toConversation } from './store/to-conversation'
import { focusComposer } from './components/lib/composerRecovery'
import { needLabel, sessionAsk } from './components/lib/presence'
import { focusWaitingCard } from './components/thread/gates/card-keys'
import { trace } from './components/lib/trace'
import { parentOf } from './store/nesting'
import { isPinned } from './store/pins'
import { focusRegion } from './shortcuts/regions'
import { openSessionAnywhere } from './place-nav'
import { getT } from './i18n'
import { usage } from './usage'

type AppState = ReturnType<typeof useStore.getState>

const log = trace('nav')

let toCard: string | null = null

export function workspaceAt(s: Pick<AppState, 'workspaces' | 'activeWorkspaceId'>, dir: 1 | -1): AppState['workspaces'][number] | undefined {
  const n = s.workspaces.length
  if (n < 2) return undefined
  const at = Math.max(0, s.workspaces.findIndex((w) => w.id === s.activeWorkspaceId))
  return s.workspaces[(at + dir + n) % n]
}

export function stepWorkspace(s: AppState, dir: 1 | -1): void {
  const to = workspaceAt(s, dir)
  if (!to) return
  log('workspace.step', { dir, to: to.id })
  usage.count('workspace.switched', { input: 'key' })
  s.switchWorkspace(to.id)
  s.flashHint(getT()('chrome.workspace.switchTip', { name: to.name }), 2000)
}

const rowOf = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-session="${CSS.escape(id)}"]`)

export function withSessionRow(s: AppState, id: string, act: (row: HTMLElement) => void): void {
  const row = rowOf(id)
  if (row) return act(row)
  if (id === s.activeId) revealSession(s, act)
}

export function renameActive(s: AppState): void {
  if (!s.activeId) return
  withSessionRow(s, s.activeId, (row) => {
    row.focus()
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }))
  })
}

export function unhideSession(s: AppState, session: AppState['sessions'][number], { sidebar = true } = {}): void {
  if (sidebar && !s.sidebarOpen) s.toggleSidebar()
  const q = s.sidebarFilter?.trim().toLowerCase()
  if (q && !session.title.toLowerCase().includes(q)) s.setSidebarFilter(null)
  let top = session
  for (let p = parentOf(s.sessions, session); p; p = parentOf(s.sessions, p)) {
    if (s.nestFolded[p.id]) s.toggleNestFold(p.id)
    top = p
  }
  if (isPinned(top)) return
  if (!s.expanded[session.projectId]) s.toggleProject(session.projectId)
  if (top.groupId && s.groupCollapsed[top.groupId]) s.toggleGroupCollapsed(top.groupId)
  const band = top.worktree?.path
  if (band && s.groupCollapsed[band]) s.toggleGroupCollapsed(band)
}

export function revealSession(s: AppState, then?: (row: HTMLElement) => void): void {
  const session = s.view === 'session' ? s.sessions.find((x) => x.id === s.activeId) : undefined
  if (session) unhideSession(s, session)
  else if (!s.sidebarOpen) s.toggleSidebar()
  log('session.reveal', { id: session?.id })
  requestAnimationFrame(() => {
    const row = session ? rowOf(session.id) : null
    if (!row) return void focusRegion('sidebar')
    row.focus()
    row.scrollIntoView({ block: 'nearest' })
    then?.(row)
  })
}

export function lastSession(s: AppState): void {
  const id = s.lastSessionId
  if (!id || id === s.activeId || !s.sessions.some((x) => x.id === id)) return
  log('session.last', { to: id })
  openSessionAnywhere(s, id)
}

interface Waiting {
  id: string
  kind: string
  title: string
  since: number
}

function longestWaiting(s: AppState): Waiting | undefined {
  let best: Waiting | undefined
  for (const x of s.sessions) {
    const status = sessionStatus(s, x.id) ?? x.status
    if (x.id === s.activeId || x.archived) continue
    if (status !== 'awaiting-permission' && status !== 'awaiting-input') continue
    const since = s.localStatusAt[x.id] ?? x.lastActiveAt
    if (best && best.since <= since) continue
    const need = needLabel(status, sessionAsk(status, s.threads[x.id])) ?? ''
    best = { id: x.id, kind: need.charAt(0).toUpperCase() + need.slice(1), title: x.title, since }
  }
  return best
}

function focusCardSoon(id: string, frames = 120): void {
  requestAnimationFrame(() => {
    if (useStore.getState().activeId !== id || focusWaitingCard() || frames <= 1) return
    focusCardSoon(id, frames - 1)
  })
}

export function goToWaiting(s: AppState): void {
  if (focusWaitingCard()) return toConversation(useStore.getState, () => {})
  const w = longestWaiting(s)
  if (!w) return s.flashHint(getT()('chrome.nav.nothingWaiting'), 2000)
  log('waiting.switch', { to: w.id })
  s.flashHint(`${w.kind} · ${w.title}`, 3000)
  toCard = w.id
  toConversation(useStore.getState, () => openSessionAnywhere(s, w.id))
  focusCardSoon(w.id)
}

export function useFocusAfterSwitch(): void {
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        const id = s.activeId
        if (!id || id === prev.activeId) return
        const card = id === toCard
        toCard = null
        if (card) return
        requestAnimationFrame(() => {
          const now = useStore.getState()
          if (now.activeId === id && !overlayAbove({ ...now, agentStack: [] })) focusComposer()
        })
      }),
    []
  )
}
