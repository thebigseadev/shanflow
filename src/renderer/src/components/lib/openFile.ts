// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InlineDoc } from '@shared/protocol'
import { useStore } from '../../store'
import { resolveActive } from '../../store/slices/glance'
import { filesRoot } from '../../store/files-root'
import { copyText } from './clipboard'
import { isCmdOrCtrl } from './keyboard'
import { relativeTo } from './viewerPath'
import { docAtRef, type AtRef } from './docAtRef'

export function openFileFromEvent(e: { metaKey: boolean; ctrlKey: boolean }, path: string, line?: number): void {
  const s = useStore.getState()
  const open = isCmdOrCtrl(e) ? s.browseFile : s.glanceFile
  if (line === undefined) open(path)
  else open(path, line)
}

export function openInlineFromEvent(
  e: { metaKey: boolean; ctrlKey: boolean },
  label: string,
  doc: InlineDoc,
  line?: number
): void {
  if (isCmdOrCtrl(e)) void window.api.openFileViewer({ path: label, inline: doc, line })
  else useStore.getState().glanceInline(label, doc, line)
}

const PLAIN = { metaKey: false, ctrlKey: false }

export async function openAtRef(
  at: AtRef,
  e: { metaKey: boolean; ctrlKey: boolean } = PLAIN
): Promise<void> {
  const found = await docAtRef(at)
  if (found) openInlineFromEvent(e, found.label, found.doc, at.line)
  else openFileFromEvent(e, at.path, at.line)
}

const kinds = new Map<string, Promise<'file' | 'dir' | null>>()

export const linkFolders = {
  kindOf: (path: string): Promise<'file' | 'dir' | null> => {
    const abs = resolveActive(useStore.getState(), path)
    let kind = kinds.get(abs)
    if (!kind) {
      if (kinds.size >= 500) kinds.clear()
      kind = window.api.pathKind(abs)
      kinds.set(abs, kind)
    }
    return kind
  },
  reveal: (path: string): void => {
    const s = useStore.getState()
    const abs = resolveActive(s, path)
    const root = filesRoot(s, s.sessions.find((x) => x.id === s.activeId)?.projectId)
    const rel = root ? relativeTo(root, abs) : undefined
    if (rel) s.browseFolder(rel)
    else void window.api.showInFinder(abs)
  },
  finder: (path: string): void => void window.api.showInFinder(resolveActive(useStore.getState(), path)),
  copyPath: (path: string): void => void copyText(resolveActive(useStore.getState(), path))
}
