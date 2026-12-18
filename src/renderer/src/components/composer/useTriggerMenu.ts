// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { matchConversations, matchProjects, projectFolderRef } from '@shared/conversation-ref'
import { sessionEngine } from '@shared/engines'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { activeCaps } from '../../store/context-window'
import { useStore } from '../../store'
import { shownStatuses } from '../../store/session-status'
import { messagingProjectScope, type AgentEngine, type AgentSummary, type PaletteItem, type SlashCommand, type TerminalInfo } from '@shared/protocol'
import { type Menu, type SessionOption, type AtItem, type SlashRow } from './MenuPopover'
import { atAgentItems, mergeFileRefs, rankByRelevance, rankFileRefs } from './mention'
import { matchTrigger, type Trigger } from './trigger'
import type { RichInputHandle } from './RichInput'
import { runPicked, slashRows } from './app-commands'
import { fastOffered } from './fast-mode'
import { trace } from '../lib/trace'

const log = trace('mention')

const keepPriorListOnFailure = (): void => {}

const AT_DEBOUNCE_MS = 70

async function loadAtItems(q: string, projectId: string | undefined, sessionId: string): Promise<{ items: AtItem[]; capped: boolean }> {
  const files = projectId
    ? await window.api.listProjectFiles(projectId, q, useStore.getState().newDirs)
    : await window.api.listFiles(sessionId, q)
  const ranked = (kind: 'file' | 'folder') =>
    rankFileRefs(
      files
        .filter((r) => (kind === 'folder' ? r.path.endsWith('/') : !r.path.endsWith('/')))
        .map((r) => ({ type: kind, path: r.path, ...(r.ignored ? { ignored: true } : {}), ...(r.root ? { root: r.root } : {}) })),
      q
    )
  return { items: mergeFileRefs(ranked('file'), ranked('folder'), q), capped: files.length >= 50 }
}

function toSlash(items: PaletteItem[]): SlashCommand[] {
  return items
    .filter((c) => c.kind !== 'agent')
    .map((c) => ({ name: c.name, description: c.description, source: c.source, kind: c.kind === 'skill' ? 'skill' : 'command' }))
}

export function useTriggerMenu(
  rich: RefObject<RichInputHandle | null>,
  newProjectId?: string,
  engine: AgentEngine = 'claude'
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

  function matchSessions(query: string): SessionOption[] {
    const me = allSessions.find((s) => s.id === activeId)
    if (!me) return []
    const q = query.toLowerCase()
    const { projects, projectLinks } = useStore.getState()
    const statuses = shownStatuses(useStore.getState())
    const scope = messagingProjectScope(projectLinks, me.projectId)
    return allSessions
      .filter((s) => scope.has(s.projectId) && s.id !== me.id && (!q || s.title.toLowerCase().includes(q)))
      .map((s) => ({
        id: s.id,
        title: s.title,
        project: s.projectId === me.projectId ? undefined : projects.find((p) => p.id === s.projectId)?.name,
        status: statuses[s.id] ?? s.status,
        disabled: s.archived
      }))
  }

  function conversationItems(query: string): AtItem[] {
    const { projects } = useStore.getState()
    const self = newProjectId ? undefined : (activeId ?? undefined)
    const me = allSessions.find((s) => s.id === self)
    return matchConversations(allSessions, self, query).map((s) => ({
      type: 'conversation',
      id: s.id,
      title: s.title,
      engine: sessionEngine(s),
      project: s.projectId === me?.projectId ? undefined : projects.find((p) => p.id === s.projectId)?.name,
      at: s.lastActiveAt
    }))
  }

  function projectItems(query: string): AtItem[] {
    const { projects } = useStore.getState()
    const lastActive = new Map<string, number>()
    for (const s of allSessions) lastActive.set(s.projectId, Math.max(lastActive.get(s.projectId) ?? 0, s.lastActiveAt))
    return matchProjects(projects, newProjectId ?? activeProject, query, (id) => lastActive.get(id) ?? 0).map((p) => ({
      type: 'project',
      id: p.id,
      name: p.name,
      path: p.path
    }))
  }

  function firstSelectable(items: { disabled?: boolean }[]): number {
    const i = items.findIndex((it) => !it.disabled)
    return i < 0 ? 0 : i
  }

  useEffect(() => {
    if (newProjectId) {
      if (engine !== 'claude') paletteRef.current = []
      else window.api.listProjectPalette(newProjectId, engine).then((p) => (paletteRef.current = p)).catch(keepPriorListOnFailure)
      return
    }
    if (!activeId) return
    window.api.listPalette(activeId).then((p) => (paletteRef.current = p)).catch(keepPriorListOnFailure)
    window.api.listAgents(activeId).then((a) => (agentsRef.current = a)).catch(keepPriorListOnFailure)
    if (activeProject) window.api.listTerminals(activeProject).then((t) => (terminalsRef.current = t)).catch(keepPriorListOnFailure)
  }, [activeId, activeProject, newProjectId, engine])

  const fast = useStore(fastOffered)
  useEffect(() => {
    if ((menu?.kind === 'slash' || openTrigger.current === 'slash') && !newProjectId) updateMenu(rich.current?.textBeforeCaret() ?? '')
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

  function slashMenu(trigger: Extract<Trigger, { kind: 'slash' }>): Menu | null {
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
    if (trigger.inline) {
      const items = [...skills, ...agents]
      return items.length ? { kind: 'slash', query: trigger.query, items, inline: true } : null
    }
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

    const trigger = matchTrigger(before)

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
      const items = matchSessions(q)
      setMenu({ kind: 'session', query: q, items })
      setHi(firstSelectable(items))
      return
    }

    if (trigger?.kind === 'terminal') {
      terminalMenu(trigger.query)
      return
    }

    if (trigger?.kind === 'at' && (activeId || newProjectId)) {
      openTrigger.current = 'at'
      const q = trigger.query
      const convs = [...conversationItems(q), ...projectItems(q)]
      setMenu((m) =>
        m && m.kind === 'at'
          ? { ...m, query: q, items: [...convs, ...m.items.filter((it) => it.type !== 'conversation' && it.type !== 'project')] }
          : { kind: 'at', query: q, items: convs, capped: false }
      )
      const seq = ++fileSeq.current
      atTimer.current = setTimeout(() => {
        void loadAtItems(q, newProjectId, activeId!).then(({ items, capped }) => {
          if (seq === fileSeq.current) setMenu((m) => (m && m.kind === 'at' ? { ...m, items: [...convs, ...items], capped } : m))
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
      if (!menu.inline && runPicked(it, engine, () => (r.replaceBeforeCaret(deleteCount, ''), closeAfterPick(false)), complete)) return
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
      if (it.type === 'file' || it.type === 'folder') {
        log('commit', { kind: 'at', pick: it.type })
        r.insertFileRef(deleteCount, it.path, it.type, it.root)
      } else if (it.type === 'project') {
        log('commit', { kind: 'at', pick: 'project' })
        const ref = projectFolderRef(it.path)
        r.insertFileRef(deleteCount, ref.path, 'folder', ref.root)
      } else if (it.type === 'conversation') {
        log('commit', { kind: 'at', pick: 'conversation', id: it.id })
        r.insertConvRef(deleteCount, { sessionId: it.id, title: it.title })
      }
      closeAfterPick()
      return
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
