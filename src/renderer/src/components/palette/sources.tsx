// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { useStore } from '../../store'
import { shownStatuses } from '../../store/session-status'
import { effectiveStatus, rosterGlyph, sessionAsks } from '../lib/presence'
import { resolveViewerPath } from '../lib/viewerPath'
import { gitClass, gitMarkOf, gitTip } from '../lib/gitStatus'
import type { FileChange } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'
import { recentAge, recentRows, recentTip, type RecentRow } from '../titlebar/recent-roster'
import { WsTile } from '../titlebar/ws-tile'
import { chordLabel } from '../lib/chords'
import { workspaceAt } from '../../session-nav'
import { PaletteIcon } from './icons'
import type { Row } from './commandRows'
import { openRevealed } from '../sidebar/revealSession'
import { linkFolders } from '../lib/openFile'

type AppState = ReturnType<typeof useStore.getState>

const NEED: Partial<Record<string, MessageKey>> = { 'awaiting-permission': 'chrome.palette.needPermission', 'awaiting-input': 'chrome.palette.needQuestion' }

export function sessionSources(s: AppState, now: number): { waiting: Row[]; recent: Row[] } {
  const statuses = shownStatuses(s)
  const asks = sessionAsks(statuses, s.threads)
  const rows: RecentRow[] = s.sessions
    .filter((x) => !x.archived)
    .map((x) => ({
      id: x.id,
      title: x.title,
      status: effectiveStatus(statuses[x.id] ?? x.status, s.tasks[x.id]),
      unseen: s.unseen[x.id] ?? false,
      offline: s.offline[x.id] ?? false,
      since: s.localStatusAt[x.id] ?? x.lastActiveAt,
      ask: asks[x.id]
    }))
  const projectName = new Map<string, string>(s.projects.map((p) => [p.id, p.name]))
  const projectOf = new Map<string, string>(s.sessions.map((x) => [x.id, x.projectId]))
  const toRow = (r: RecentRow): Row => {
    const need = NEED[r.status]
    return {
      id: `sess-${r.id}`,
      label: r.title,
      glyph: rosterGlyph(r.status, r.unseen, r.offline),
      also: projectName.get(projectOf.get(r.id)!),
      tip: need ? getT()('chrome.palette.needsYou', { need: getT()(need), age: recentAge(r.since, now) }) : recentTip(r),
      run: () => openRevealed(r.id)
    }
  }
  const sorted = recentRows(rows)
  return {
    waiting: sorted.filter((r) => NEED[r.status]).map(toRow),
    recent: sorted.filter((r) => !NEED[r.status]).map(toRow)
  }
}

export function paletteProject(s: AppState): AppState['projects'][number] | undefined {
  const id = s.sessions.find((x) => x.id === s.activeId)?.projectId ?? s.selectedProjectId
  return s.projects.find((p) => p.id === id)
}

export type GitOf = (absPath: string) => FileChange | undefined

export function fileRow(s: AppState, path: string, projectPath: string | undefined, gitOf?: GitOf): Row {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const abs = resolveViewerPath(projectPath, path)
  const mark = gitMarkOf(gitOf?.(abs))
  return {
    id: `file-${path}`,
    label: path.slice(cut + 1) || path,
    also: cut > 0 ? path.slice(0, cut) : undefined,
    path,
    nameClass: gitClass(mark),
    tip: mark ? gitTip(mark) : undefined,
    icon: <PaletteIcon name="file" />,
    run: () => void linkFolders.kindOf(abs).then((k) => (k === 'dir' ? linkFolders.reveal(abs) : s.glanceFile(abs)))
  }
}

const ABSOLUTE = /^(\/[^/]+\/|~[\\/]|[A-Za-z]:[\\/])/

export type FileOf = (path: string, inProject?: boolean) => Row

export function pastedRow(raw: string, found: readonly string[], fileOf: FileOf): Row | null {
  if (ABSOLUTE.test(raw)) return fileOf(raw.startsWith('~') ? window.api.homeDir + raw.slice(1) : raw, false)
  const rel = raw.replace(/^\.\//, '')
  return rel.includes('/') && !/\s/.test(rel) && found.includes(rel) ? fileOf(rel) : null
}

export function workspaceRows(s: AppState): Row[] {
  const next = workspaceAt(s, 1)?.id
  const prev = workspaceAt(s, -1)?.id
  return s.workspaces
    .filter((w) => w.id !== s.activeWorkspaceId)
    .map((w) => {
      const key = w.id === next ? chordLabel('workspace.next') : w.id === prev ? chordLabel('workspace.prev') : ''
      return {
        id: `ws-${w.id}`,
        label: w.name,
        icon: <WsTile ws={w} initial />,
        words: ['workspace', 'switch'],
        ...(key ? { key } : {}),
        run: () => s.switchWorkspace(w.id)
      }
    })
}
