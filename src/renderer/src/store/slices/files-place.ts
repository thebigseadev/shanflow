// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import type { FilesFile, State } from '../types'
import { isDockShownView, panelOpen, reviewDockShown } from '../dock-visibility'
import { filesProjectOf, filesRoot } from '../files-root'
import { keepOpen } from '../keep-open'
import { registerToolSlot } from '../tool-slot'
import { trace } from '../../components/lib/trace'
import { resolveAndNote, viewerProject } from './glance'
import type { Slice, StoreGet, StoreSet } from './kit'

const log = trace('store')

export function filesShownAt(s: State): InAppPlacement | null {
  if (s.filesAt) return s.filesAt
  return s.panelFacet === 'files' && panelOpen(s) && isDockShownView(s.view) && !reviewDockShown(s) ? 'dock' : null
}

export function filesGiveWay(s: Pick<State, 'filesAt'>): Partial<State> {
  return s.filesAt ? { filesAt: null } : {}
}

export interface FilesPlaceSlice {
  filesAt: 'float' | 'full' | null
  filesFile: FilesFile | null
  filesDir: { rel: string } | null

  browseFile(path: string, line?: number, rendered?: boolean): void
  compareFile(path: string, branch: string): void
  browseFolder(rel: string): void
  closeFilesFile(): void
  showFiles(placement?: InAppPlacement): void
  placeFiles(placement: InAppPlacement, file?: FilesFile | null): void
  hideFiles(): void
  openFilesWindow(): void
  toggleFiles(): void
}

function takeSlot(set: StoreSet, get: StoreGet, at: InAppPlacement): void {
  const s = get()
  s.showSide()
  if (at === 'float') {
    if (panelOpen(s)) s.toggleDockCollapsed()
  } else {
    if (at === 'dock') set({ filesAt: null })
    s.setPanelFacet('files')
    if (at === 'dock' && get().dockCollapsed) get().toggleDockCollapsed()
  }
  set({
    filesAt: at === 'dock' ? null : at,
    reviewFull: false,
    reviewFloat: false,
    reviewDocked: false,
    ...(s.activeId != null && !isDockShownView(s.view) ? { view: 'session' } : {})
  })
}

const openFolder = (s: State): string | null | undefined => s.activeId && filesRoot(s, filesProjectOf(s))

export const createFilesPlaceSlice: Slice<FilesPlaceSlice> = (set, get, store) => {
  keepOpen(store, openFolder, { filesFile: null, filesDir: null }, ({ filesFile, filesDir }) => ({ filesFile, filesDir }))
  return filesPlace(set, get)
}

const filesPlace = (set: StoreSet, get: StoreGet): FilesPlaceSlice => ({
  filesAt: null,
  filesFile: null,
  filesDir: null,

  browseFile: (path, line, rendered) => {
    const s = get()
    const file = { path: resolveAndNote(s, path), line, rendered }
    log('browseFile', { at: filesShownAt(s) })
    if (filesShownAt(s) == null) s.summonTool('files')
    set({ filesFile: file, ...(s.glance ? { glance: null } : {}) })
  },

  browseFolder: (rel) => {
    const s = get()
    log('browseFolder', { at: filesShownAt(s) })
    if (filesShownAt(s) == null) s.summonTool('files')
    set({ filesDir: { rel }, filesFile: null, ...(s.glance ? { glance: null } : {}) })
  },

  compareFile: (path, branch) => {
    const s = get()
    log('compareFile', { at: filesShownAt(s) })
    if (filesShownAt(s) == null) s.summonTool('files')
    set({ filesFile: { path, compare: branch }, ...(s.glance ? { glance: null } : {}) })
  },

  closeFilesFile: () => set({ filesFile: null }),

  showFiles: (placement) => {
    const at = placement ?? filesShownAt(get()) ?? get().placements.files
    log('showFiles', { at })
    get().rememberPlacement('files', at)
    takeSlot(set, get, at)
  },

  placeFiles: (placement, file) => {
    log('placeFiles', { from: filesShownAt(get()), to: placement })
    if (file !== undefined) set({ filesFile: file })
    get().showFiles(placement)
  },

  hideFiles: () => {
    const s = get()
    log('hideFiles', { at: filesShownAt(s) })
    if (s.panelFacet === 'files' && panelOpen(s)) s.toggleDockCollapsed()
    set({ filesAt: null })
  },

  openFilesWindow: () => {
    const s = get()
    const f = s.filesFile
    if (f) s.openFile(f.path, f.line)
    else void window.api.openFileViewer({ project: viewerProject(s) })
    s.hideFiles()
    set({ filesFile: null })
  },

  toggleFiles: () => {
    const s = get()
    const at = filesShownAt(s)
    if (s.sideHidden && at !== 'full') {
      s.showSide()
      if (at) return
    }
    if (at) s.hideFiles()
    else s.summonTool('files')
  }
})

registerToolSlot('files', {
  show: (s, p) => s.showFiles(p),
  hide: (s) => s.hideFiles()
})
