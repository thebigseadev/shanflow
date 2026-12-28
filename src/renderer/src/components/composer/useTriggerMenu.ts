// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { activeCaps } from '../../store/context-window'
import { useStore } from '../../store'
import { shownStatuses } from '../../store/session-status'
import { messagingProjectScope, type AgentEngine, type IsolationSetup, type Session, type AgentSummary, type PaletteItem, type SlashCommand, type TerminalInfo } from '@shared/protocol'
import { type Menu, type SessionOption, type SlashRow } from './MenuPopover'
import { atAgentItems, rankByRelevance } from './mention'
import { loadAtItems } from './at-items'
import { matchTrigger, type Trigger } from './trigger'
import type { RichInputHandle } from './RichInput'
import { runPicked, slashRows } from './app-commands'
import { fastOffered } from './fast-mode'
import { boardPickRows } from './board-pick'
import { boardRefLook } from './board-ref'
import { boardHolderLive, projectBoard } from './board-ref-store'
import { trace } from '../lib/trace'

const log = trace('mention')

const keepPriorListOnFailure = (): void => {}

const AT_DEBOUNCE_MS = 70
const SESSION_MENU_CAP = 50

function toSlash(items: PaletteItem[]): SlashCommand[] {
  return items
    .filter((c) => c.kind !== 'agent')
    .map((c) => ({ name: c.name, description: c.description, source: c.source, kind: c.kind === 'skill' ? 'skill' : 'command' }))
}

function sessionOptions(allSessions: Session[], activeId: string | null, query: string): SessionOption[] {
  const me = allSessions.find((s) => s.id === activeId)
  if (!me) return []
  const q = query.toLowerCase()
  const { projects, projectLinks } = useStore.getState()
  const statuses = shownStatuses(useStore.getState())
  const scope = messagingProjectScope(projectLinks, me.projectId)
  return allSessions
    .filter((s) => scope.has(s.projectId) && s.id !== me.id && (!q || s.title.toLowerCase().includes(q)))
    .sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || b.lastActiveAt - a.lastActiveAt)
    .map((s) => ({
      id: s.id,
      title: s.title,
      project: s.projectId === me.projectId ? undefined : projects.find((p) => p.id === s.projectId)?.name,
      status: statuses[s.id] ?? s.status,
      disabled: s.archived
    }))
}

function firstSelectable(items: { disabled?: boolean }[]): number {
  const i = items.findIndex((it) => !it.disabled)
  return i < 0 ? 0 : i
}

function insertBoardPick(r: RichInputHandle, menu: Extract<Menu, { kind: 'board' }>, index: number, deleteCount: number): void {
  const it = menu.items[index]
  if (it) r.insertBoardRef(deleteCount, boardRefLook(menu.board, it, boardHolderLive(useStore.getState(), it)))
}

export function useTriggerMenu(
  rich: RefObject<RichInputHandle | null>,
  newProjectId?: string,
  engine: AgentEngine = 'claude',
  isolation?: IsolationSetup | null
): {
  menu: Menu
  hi: number
  setHi: (n: number | ((h: number) => number)) => void
  updateMenu: (before: string) => void
  selectItem: (index: number, complete?: boolean) => void
  closeMenu: () => void
  matchSessions: (query: string) => SessionOption[]
  refreshing: boolean
} {
  const [menu, setMenu] = useState<Menu>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [hi, setHi] = useState(0)
  const activeId = useStore((s) => s.activeId)
  const activeProject = useStore((s) => s.sessions.find((x) => x.id === s.activeId)?.projectId)
  const allSessions = useStore((s) => s.sessions)
  const liveCommands = useStore((s) => (activeId ? s.commands[activeId] : undefined))
  const seedCommands = useStore((s) => s.seedCommands)
  const readsFresh = useStore((s) => activeCaps(s).skills !== 'claude-disk')
  const paletteRef = useRef<PaletteItem[]>([])
  const agentsRef = useRef<AgentSummary[]>([])
  const terminalsRef = useRef<TerminalInfo[]>([])
  const openTrigger = useRef<'slash' | 'at' | 'terminal' | null>(null)
  const fileSeq = useRef(0)
  const atTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const openedKind = useRef<Trigger['kind'] | null>(null)

  useEffect(() => () => clearTimeout(atTimer.current), [])

  const closeMenu = useCallback(() => {
    clearTimeout(atTimer.current)
    openedKind.current = null
    setMenu(null)
  }, [])

  const matchSessions = (query: string): SessionOption[] => sessionOptions(allSessions, activeId, query)

  useEffect(() => {
    if (newProjectId) {
      if (!useStore.getState().boards[newProjectId]) void useStore.getState().loadBoard(newProjectId)
      paletteRef.current = []
      return
    }
    if (!activeId) return
    window.api.listPalette(activeId).then((p) => (paletteRef.current = p)).catch(keepPriorListOnFailure)
    window.api.listAgents(activeId).then((a) => (agentsRef.current = a)).catch(keepPriorListOnFailure)
    if (activeProject) window.api.listTerminals(activeProject).then((t) => (terminalsRef.current = t)).catch(keepPriorListOnFailure)
  }, [activeId, activeProject, newProjectId, engine])

  const fast = useStore(fastOffered)
  useEffect(() => {
    if (menu?.kind === 'slash' && !newProjectId) updateMenu(rich.current?.textBeforeCaret() ?? '')
  }, [liveCommands, fast])

  function refreshPalette() {
    const load = newProjectId
      ? window.api.listProjectPalette(newProjectId, engine)
      : activeId
        ? window.api.listPalette(activeId)
        : null
    if (!load) return
    setRefreshing(true)
    load
      .then((p) => {
        paletteRef.current = p
        updateMenu(rich.current?.textBeforeCaret() ?? '')
      })
      .catch(keepPriorListOnFailure)
      .finally(() => setRefreshing(false))
  }

  function slashMenu(trigger: Extract<Trigger, { kind: 'slash' }>): Menu {
    if (openTrigger.current !== 'slash') {
      openTrigger.current = 'slash'
      if (newProjectId) refreshPalette()
      else if (activeId) {
        seedCommands(activeId, readsFresh)
        window.api
          .listAgents(activeId)
          .then((a) => {
            agentsRef.current = a
            updateMenu(rich.current?.textBeforeCaret() ?? '')
          })
          .catch(keepPriorListOnFailure)
      }
    }
    const q = trigger.query.toLowerCase()
    const live = activeId ? useStore.getState().commands[activeId] : undefined
    const cmdRows = slashRows(newProjectId ? toSlash(paletteRef.current) : (live ?? []), engine, !newProjectId, q)
    const commands = cmdRows.filter((c) => c.itemKind !== 'skill')
    const skills = cmdRows.filter((c) => c.itemKind === 'skill')
    const agents = atAgentItems(agentsRef.current, paletteRef.current, !!newProjectId, q).map(
      (a): SlashRow => ({ kind: 'agent', ...a })
    )
    return { kind: 'slash', query: trigger.query, items: [...commands, ...skills, ...agents] }
  }

  function terminalMenu(query: string): void {
    if (!activeId || !activeProject || newProjectId) return setMenu(null)
    if (openTrigger.current !== 'terminal') {
      openTrigger.current = 'terminal'
      window.api.listTerminals(activeProject).then((t) => {
        terminalsRef.current = t
        updateMenu(rich.current?.textBeforeCaret() ?? '')
      }).catch(keepPriorListOnFailure)
    }
    const items = rankByRelevance(terminalsRef.current, query.toLowerCase(), (t) => ({ name: t.name }))
    setMenu(items.length ? { kind: 'terminal', query, items } : null)
  }

  function updateMenu(before: string) {
    setHi(0)
    clearTimeout(atTimer.current)

    const board = projectBoard(useStore.getState(), newProjectId ?? activeProject)
    const trigger = matchTrigger(before, { board: board?.on })

    const kind = trigger?.kind ?? null
    if (kind !== openedKind.current) {
      openedKind.current = kind
      if (kind) log('open', { kind })
    }

    if (trigger?.kind === 'slash') {
      setMenu(slashMenu(trigger))
      return
    }

    if (trigger?.kind === 'session' && activeId) {
      openTrigger.current = null
      const q = trigger.query
      const items = matchSessions(q).slice(0, SESSION_MENU_CAP)
      setMenu({ kind: 'session', query: q, items })
      setHi(firstSelectable(items))
      return
    }

    if (trigger?.kind === 'terminal') {
      terminalMenu(trigger.query)
      return
    }

    if (trigger?.kind === 'board' && board) {
      openTrigger.current = null
      return setMenu({ kind: 'board', query: trigger.query, board, items: boardPickRows(board, trigger.query) })
    }

    if (trigger?.kind === 'at' && (activeId || newProjectId)) {
      openTrigger.current = 'at'
      const q = trigger.query
      setMenu((m) => (m && m.kind === 'at' ? { ...m, query: q } : { kind: 'at', query: q, items: [], capped: false }))
      const seq = ++fileSeq.current
      atTimer.current = setTimeout(() => {
        void loadAtItems(q, newProjectId ? { projectId: newProjectId, isolation } : undefined, activeId!).then(({ items, capped }) => {
          if (seq === fileSeq.current) setMenu((m) => (m && m.kind === 'at' ? { ...m, items, capped } : m))
        })
      }, AT_DEBOUNCE_MS)
      return
    }

    openTrigger.current = null
    setMenu(null)
  }

  function selectItem(index: number, complete?: boolean) {
    if (!menu) return
    const r = rich.current
    if (!r) return
    const deleteCount = 1 + menu.query.length
    const closeAfterPick = (refocus = true): void => {
      clearTimeout(atTimer.current)
      openTrigger.current = null
      openedKind.current = null
      setMenu(null)
      if (refocus) requestAnimationFrame(() => r.focus())
    }

    if (menu.kind === 'slash') {
      const it = menu.items[index]
      if (!it) return
      if (runPicked(it, engine, () => (r.replaceBeforeCaret(deleteCount, ''), closeAfterPick(false)), complete)) return
      if (it.kind === 'agent') {
        log('commit', { kind: 'slash', pick: 'agent', name: it.name })
        r.insertAgentChip(deleteCount, it.name)
      } else {
        log('commit', { kind: 'slash', name: it.name })
        r.replaceBeforeCaret(deleteCount, `/${it.name} `)
      }
      closeAfterPick()
      return
    }

    if (menu.kind === 'at') {
      const it = menu.items[index]
      if (!it) return
      if (it.type !== 'agent') {
        log('commit', { kind: 'at', pick: it.type })
        r.insertFileRef(deleteCount, it.path, it.type, it.root)
      }
      closeAfterPick()
      return
    }

    if (menu.kind === 'board') {
      insertBoardPick(r, menu, index, deleteCount)
      return closeAfterPick()
    }

    if (menu.kind === 'terminal') {
      const t = menu.items[index]
      if (!t) return
      log('commit', { kind: 'terminal' })
      r.insertTermRef(deleteCount, { terminalId: t.terminalId, name: t.name })
      closeAfterPick()
      return
    }

    const sess = menu.items[index]
    if (!sess || sess.disabled) return
    log('commit', { kind: 'session', id: sess.id })
    r.insertChip(deleteCount, { id: sess.id, name: sess.title })
    closeAfterPick()
  }

  return { menu, hi, setHi, updateMenu, selectItem, closeMenu, matchSessions, refreshing }
}
