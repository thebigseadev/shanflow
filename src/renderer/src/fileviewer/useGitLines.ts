// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo } from 'react'
import type { FileContent } from '@shared/protocol'
import { gitMarkOf } from '../components/lib/gitStatus'
import { useGitFiles, useOpenChange } from '../components/lib/useGitFiles'
import { lineMarks, type GitLines } from './gitMarks'

const NONE = new Map()

export function useGitLines(path: string, content: FileContent | undefined): GitLines | undefined {
  const f = useGitFiles()(path)
  const openChange = useOpenChange()
  const text = content?.kind === 'text' ? content.text : undefined
  return useMemo(() => {
    const mark = gitMarkOf(f)
    if (!f || text == null || (mark !== 'mod' && mark !== 'conf')) return undefined
    const open = (change: number): void => openChange?.(f.path, change)
    if (mark === 'conf') return { bars: NONE, wedges: NONE, conflict: true, open }
    return { ...lineMarks(f, text.replace(/\n$/, '').split('\n').length), conflict: false, open }
  }, [f, text, openChange])
}
