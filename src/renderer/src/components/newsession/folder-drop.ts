// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DragEvent } from 'react'
import { useStore } from '../../store'

export function onFolderDrop(e: DragEvent): void {
  const files = [...e.dataTransfer.files]
  if (e.defaultPrevented || !files.length) return
  e.preventDefault()
  void useStore.getState().addProjectsAt(files.map((f) => window.api.pathForFile(f)))
}
