// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot, type DiffLine, type InlineDoc, type ViewerProject } from '@shared/protocol'
import type { GlanceMessage, GlancePic, GlanceTarget, State } from '../types'
import { imageDoc, messageDoc } from '../../components/thread/prose/inlineDoc'
import { relativeTo, resolveViewerPath } from '../../components/lib/viewerPath'
import type { Slice } from './kit'
import { filesProjectOf, filesRoot, filesWorktree } from '../files-root'

const api = window.api

export interface GlanceSlice {
  glance: GlanceTarget | null

  openFile(path: string, line?: number): void
  glanceFile(path: string, line?: number): void
  glanceInline(label: string, doc: InlineDoc, line?: number): void
  glanceDiff(path: string, diff: DiffLine[], line?: number): void
  glancePics(pics: GlancePic[], at: number): void
  glanceMessages(list: GlanceMessage[], at: number): void
  glanceStep(dir: 1 | -1): void
  closeGlance(): void
  promoteGlance(rendered?: boolean): void
  openGlanceWindow(): void
}

export function resolveActive(s: Pick<State, 'sessions' | 'activeId'>, path: string): string {
  const sess = s.sessions.find((x) => x.id === s.activeId)
  return resolveViewerPath(sess && sessionRoot(sess), path, window.api.homeDir)
}

export function resolveAndNote(
  s: Pick<State, 'sessions' | 'projects' | 'activeId' | 'noteRecentFile'>,
  path: string
): string {
  const sess = s.sessions.find((x) => x.id === s.activeId)
  const abs = resolveActive(s, path)
  if (sess) void api.pathKind(abs).then((k) => k === 'file' && s.noteRecentFile(sess.projectId, path, 'viewed'))
  return abs
}

export function viewerProject(s: Pick<State, 'sessions' | 'projects' | 'activeId'>): ViewerProject | undefined {
  const pid = s.sessions.find((x) => x.id === s.activeId)?.projectId
  const p = s.projects.find((x) => x.id === pid)
  return p && { id: p.id, name: p.name, path: filesRoot(s, pid)!, worktree: filesWorktree(s, pid), sessionId: s.activeId! }
}

export const createGlanceSlice: Slice<GlanceSlice> = (set, get) => ({
  glance: null,

  openFile: (path, line) =>
    api.openFileViewer({ path: resolveAndNote(get(), path), line, project: viewerProject(get()) }),

  glanceFile: (path, line) => set({ glance: { path: resolveAndNote(get(), path), line } }),
  glanceInline: (label, doc, line) => set({ glance: { path: label, inline: doc, line } }),
  glanceDiff: (path, diff, line) => set({ glance: { path: resolveAndNote(get(), path), line, diff } }),
  glancePics: (pics, at) => {
    const pic = pics[at]!
    const label = pic.label.replaceAll('/', '\u2215')
    set({ glance: { path: label, inline: imageDoc(pic.src), walk: { pics, at } } })
    if (pic.full)
      void api.fullImage(pic.full).then((url) => {
        const g = get().glance
        if (url && g?.walk?.pics === pics && g.walk.at === at) set({ glance: { ...g, inline: imageDoc(url) } })
      })
  },
  glanceMessages: (list, at) => {
    const m = list[at]!
    set({ glance: { path: m.label, inline: messageDoc(m.id, m.text, m.reply), messages: { list, at } } })
  },
  glanceStep: (dir) => {
    const { walk, messages } = get().glance ?? {}
    const at = (walk ?? messages)?.at
    if (at === undefined) return
    const to = at + dir
    if (walk && to >= 0 && to < walk.pics.length) get().glancePics(walk.pics, to)
    if (messages && to >= 0 && to < messages.list.length) get().glanceMessages(messages.list, to)
  },
  closeGlance: () => set({ glance: null }),
  promoteGlance: (rendered) => {
    const s = get()
    const g = s.glance
    if (!g) return
    if (s.activeId) return s.browseFile(g.path, g.line, rendered)
    const root = filesRoot(s, filesProjectOf(s))
    s.openFiles(undefined, (root && relativeTo(root, g.path)) || g.path)
  },
  openGlanceWindow: () => {
    const g = get().glance
    if (!g) return
    if (g.inline) api.openFileViewer({ path: g.path, inline: g.inline, line: g.line, project: viewerProject(get()) })
    else get().openFile(g.path, g.line)
    set({ glance: null })
  }
})
