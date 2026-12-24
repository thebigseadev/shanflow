// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isolatedIn, type Session } from '@shared/protocol'
import { sessionEngine } from '@shared/engines'
import { shortcut } from '@shared/shortcuts/registry'
import type { useStore } from '../../store'
import type { PaletteScope } from '../../store/slices/shell'
import type { RosterGlyph } from '../lib/presence'
import { stepZoom } from '../../fontScale'
import { activateRail, type RailTarget } from '../../rail'
import { DetailsGlyph, FilesGlyph, Fork, GlobeGlyph, SquareKanban, TerminalToolGlyph } from '../icons'
import { openBoardPanel } from '../board/BoardMoreRow'
import { chordLabel } from '../lib/chords'
import { openRecent } from '../titlebar/recent-roster'
import { inListedWorktree } from '../../store/session-sort'
import { contextReadout } from '../titlebar/context-readout'
import { sessionEngineOf } from '../../store/context-window'
import { remoteOffered } from '../../store/remote-status'
import { turnRunning } from '../../store/session-status'
import { moveHeld, moveHeldBy, moveHeldTip, turnHolds } from '../../store/worktree-move'
import { forkEngines } from '../worktree/fork-engines'
import { lastSession, renameActive } from '../../session-nav'
import { stepPlace } from '../../place-nav'
import { askToPush } from '../../shortcuts/menu-bindings'
import { openDeleteSheet, openGroupMenu } from '../sidebar/openGroupMenu'
import { openWorkflow } from '../composer/app-commands'
import { getT } from '../../i18n'
import { PaletteIcon, type PaletteIconName } from './icons'
import { boundRows, runBound } from './boundRows'
import { placementRows } from './placementRows'
import type { Searchable } from './match'

type AppState = ReturnType<typeof useStore.getState>

export interface Row extends Searchable {
  id: string
  icon?: React.ReactNode
  glyph?: RosterGlyph
  key?: string
  tip?: string | undefined
  path?: string | undefined
  nameClass?: string | undefined
  scope?: PaletteScope
  held?: boolean
  run: () => void
}

interface Extra {
  icon?: PaletteIconName | React.ReactNode
  words?: readonly string[]
  also?: string | undefined
}

const iconOf = (icon: Extra['icon']): React.ReactNode =>
  typeof icon === 'string' ? <PaletteIcon name={icon as PaletteIconName} /> : icon

function row(id: string, label: string, run: () => void, extra: Extra = {}): Row {
  return { id, label, run, icon: iconOf(extra.icon), words: extra.words, also: extra.also }
}

function command(id: string, label: string, run: () => void, extra: Extra = {}): Row {
  const words = [...(extra.words ?? []), ...(shortcut(id)?.synonyms ?? [])]
  const key = chordLabel(id)
  return { ...row(id, label, run, { ...extra, words: [...new Set(words)] }), ...(key ? { key } : {}) }
}

const inSession = (s: AppState): boolean => s.view === 'session' && !!s.activeId

function zoomTo(s: AppState, dir: 1 | -1 | 0): void {
  s.setAppFontScale(stepZoom(s.appFontScale, dir))
}

function schedulePromptHere(s: AppState): void {
  const session = s.sessions.find((x) => x.id === s.activeId)
  if (!session) return
  s.openScheduleForm({ target: { kind: 'session', sessionId: session.id }, projectId: session.projectId })
}

function findHowToRun(s: AppState): void {
  const pid =
    s.sessions.find((x) => x.id === s.activeId)?.projectId ??
    s.selectedProjectId ??
    s.projects.find((p) => p.workspaceId === s.activeWorkspaceId)?.id
  if (!pid) return void s.addProject()
  void s.findHowToRun(pid)
}

export function openActions(s: AppState): Row[] {
  const t = getT()
  return [
    command('shortcuts', t('chrome.palette.shortcuts'), () => s.openSettings('shortcuts'), { icon: 'keys', words: ['keys', 'keymap', 'hotkeys'] }),
    command('scheduled', t('chrome.palette.scheduled'), () => s.openSchedules(), { icon: 'scheduled', words: ['tasks', 'repeats', 'cron'] }),
    command('insights', t('chrome.palette.insights'), () => s.openDashboard(), { icon: 'insights', words: ['usage', 'savings', 'cost', 'tokens'] }),
    row('new-smart-run', t('chrome.palette.findHowToRun'), () => findHowToRun(s), {
      icon: 'plus',
      words: ['run', 'commands', 'smart run', 'script', 'dev server']
    })
  ]
}

export function hereActions(s: AppState): Row[] {
  const t = getT()
  const session = inSession(s) ? s.sessions.find((x) => x.id === s.activeId) : undefined
  if (!session) return []
  const id = session.id
  const usage = s.usage[id]
  const used = usage
    ? Math.round(contextReadout(usage, s.effectiveOptions(id).autoCompactCeiling, sessionEngineOf(s, id)).pct)
    : null
  const review = isolatedIn(session)
    ? command('rail.changes', t('chrome.palette.reviewBranch'), () => activateRail(s, 'changes'), {
        icon: 'branch',
        words: ['merge', 'changes', 'diff']
      })
    : command('rail.changes', t('chrome.palette.reviewChanges'), () => activateRail(s, 'changes'), { icon: 'review', words: ['changes', 'diff'] })
  const project = s.projects.find((p) => p.id === session.projectId)
  return [
    review,
    row('compact', t('chrome.palette.compact'), () => void s.compact(id), { icon: 'compact', also: used == null ? undefined : t('chrome.palette.pctUsed', { pct: used }) }),
    command('rename', t('chrome.palette.renameSession'), () => renameActive(s), { icon: 'rename' }),
    ...(session.parentId || inListedWorktree(s, session)
      ? []
      : [row('move-group', t('chrome.palette.moveToGroup'), () => openGroupMenu(s), { icon: 'move', words: ['group'] })]),
    ...(session.parentId || session.worktree || session.enteredWorktree ? [] : [moveToWorktreeRow(s, session)]),
    ...(forkEngines(s, sessionEngine(session)).length ? [forkToWorktreeRow(s, session)] : []),
    row('new-worktree', t('chrome.palette.newWorktree'), () => s.startWorktreeName(session.projectId), { icon: 'plus', also: project?.name, words: ['isolated', 'branch'] }),
    row('delete', t('chrome.palette.deleteSession'), () => openDeleteSheet(s), { icon: 'del', words: ['remove'] })
  ]
}

function moveToWorktreeRow(s: AppState, session: Session): Row {
  const t = getT()
  const held = moveHeldBy(s, session.projectId)
  const r = row('move-worktree', t('chrome.palette.moveToWorktree'), () => s.startMoveToWorktree(session.id), {
    icon: 'branch',
    also: held ? moveHeld().toLowerCase() : undefined,
    words: ['worktree', 'isolate', 'branch']
  })
  return held ? { ...r, held: true, tip: moveHeldTip(held, session.id) } : r
}

function forkToWorktreeRow(s: AppState, session: Session): Row {
  const t = getT()
  const held = turnHolds(s, session.id)
  const r = row('fork-worktree', t('chrome.palette.forkToWorktree'), () => s.startForkToWorktree(session.id), {
    icon: <Fork />,
    also: held ? moveHeld().toLowerCase() : undefined,
    words: ['worktree', 'isolate', 'branch', 'copy']
  })
  return held ? { ...r, held, tip: moveHeldTip(session, session.id) } : r
}

const rail = (s: AppState, id: RailTarget, label: string, icon: React.ReactNode): Row =>
  command(`rail.${id}`, label, () => (id === 'browser' ? s.focusBrowserAddress() : activateRail(s, id)), { icon })

function goRows(s: AppState): Row[] {
  const t = getT()
  const projectId = s.sessions.find((x) => x.id === s.activeId)?.projectId ?? s.selectedProjectId
  return [
    command('newSession', t('chrome.palette.newSession'), () => runBound('newSession'), {
      icon: 'plus',
      also: s.projects.find((p) => p.id === projectId)?.name,
      words: ['create', 'start']
    }),
    { ...command('quickOpen', t('chrome.palette.openFile'), () => s.openCommandPalette('files'), { icon: 'file', words: ['quick open', 'go to file'] }), scope: 'files' },
    command('settings', t('chrome.palette.settings'), () => s.openSettings(), { icon: 'settings', words: ['options'] }),
    command('recent', t('chrome.palette.recent'), () => openRecent(s.lastSessionId), { icon: 'recent', words: ['roster'] }),
    command('searchAll', t('chrome.palette.searchAll'), () => s.openSearch(), { icon: 'search', words: ['find', 'transcripts', 'messages'] }),
    command('session.prev', t('chrome.palette.prevSession'), () => stepPlace(s, -1, true), { icon: 'prev' }),
    command('session.next', t('chrome.palette.nextSession'), () => stepPlace(s, 1, true), { icon: 'next' }),
    command('session.last', t('chrome.palette.lastSession'), () => lastSession(s), { icon: 'last', words: ['toggle', 'previous', 'back', 'switch'] }),
    command('rail.files', t('chrome.palette.browseFiles'), () => (inSession(s) ? s.summonTool('files') : s.openFiles()), { icon: <FilesGlyph />, words: ['project tree'] })
  ]
}

function panelRows(s: AppState): Row[] {
  const t = getT()
  if (!inSession(s)) return []
  return [
    rail(s, 'details', t('chrome.palette.details'), <DetailsGlyph />),
    rail(s, 'browser', t('chrome.palette.browser'), <GlobeGlyph />),
    rail(s, 'terminal', t('chrome.palette.terminal'), <TerminalToolGlyph />),
    command('terminalBottom', t('chrome.palette.terminalBottom'), () => s.placeTerminal('bottom'), { icon: <TerminalToolGlyph />, words: ['panel', 'under'] }),
    rail(s, 'tasks', t('chrome.palette.backgroundTasks'), null),
    command('board', t('board.palette.open'), openBoardPanel, { icon: <SquareKanban />, words: ['kanban', 'tracking', 'items'] }),
    command('workflow', t('chrome.palette.workflow'), () => openWorkflow(s, s.activeId!)),
    command('sidePanel', t('chrome.palette.sidePanel'), () => s.pressSideToggle(), { words: ['show', 'hide'] }),
    command('asides', t('chrome.palette.sideChats'), () => s.toggleAsides(), { words: ['side questions'] }),
    command('messages', t('chrome.palette.messages'), () => s.setMsgList(true), { words: ['conversations'] })
  ]
}

function sessionRows(s: AppState): Row[] {
  const t = getT()
  const id = s.activeId
  const hasChanges = !!(id && s.changes[id]?.files.length)
  const running = turnRunning(s, id)
  const session = inSession(s) ? s.sessions.find((x) => x.id === id) : undefined
  const worktree = session?.worktree
  return [
    ...(s.view === 'session' || s.view === 'new' ? [command('attach', t('chrome.palette.attach'), () => s.requestComposer('attach'))] : []),
    ...(hasChanges ? [command('reviewWindow', t('chrome.palette.reviewWindow'), () => void s.openReviewWindow())] : []),
    ...(session ? [command('push', t('chrome.palette.push'), () => void askToPush(s))] : []),
    ...(id && worktree ? [command('branchDiff', t('chrome.palette.branchDiff'), () => s.openReviewScoped(id, worktree.base), { also: worktree.base })] : []),
    ...(id && running ? [command('stop', t('chrome.palette.stop'), () => void s.interrupt(id), { words: ['interrupt'] })] : []),
    ...(session ? [row('schedule-here', t('chrome.palette.scheduleHere'), () => schedulePromptHere(s))] : []),
    ...(session && remoteOffered(s, session) ? [row('remote', t('chrome.palette.remote'), () => s.openRemoteControl(), { words: ['phone'] })] : [])
  ]
}

function viewRows(s: AppState): Row[] {
  const t = getT()
  const compact = s.density === 'compact'
  return [
    command('sidebar', t('chrome.palette.toggleSidebar'), () => s.toggleSidebar()),
    command('zoomIn', t('chrome.palette.zoomIn'), () => zoomTo(s, 1)),
    command('zoomOut', t('chrome.palette.zoomOut'), () => zoomTo(s, -1)),
    command('zoomReset', t('chrome.palette.actualSize'), () => zoomTo(s, 0)),
    ...(s.turnNotices.length ? [command('clearNotices', t('chrome.palette.clearNotices'), () => s.clearTurnNotices())] : []),
    row('theme', t('chrome.palette.theme'), () => s.toggleTheme(), { words: ['theme'] }),
    row('density', compact ? t('chrome.palette.densityComfortable') : t('chrome.palette.densityCompact'), () => s.setDensity(compact ? 'comfortable' : 'compact'))
  ]
}

function settingsRows(s: AppState): Row[] {
  const t = getT()
  return [
    row('set-claude', t('chrome.palette.settingsClaude'), () => s.openSettings('claude')),
    row('set-perms', t('chrome.palette.settingsPerms'), () => s.openSettings('permissions')),
    row('set-mcp', t('chrome.palette.mcp'), () => s.openMcp())
  ]
}

export function moreActions(s: AppState): Row[] {
  return [...goRows(s), ...boundRows(s), ...panelRows(s), ...placementRows(s), ...sessionRows(s), ...viewRows(s), ...settingsRows(s)]
}
