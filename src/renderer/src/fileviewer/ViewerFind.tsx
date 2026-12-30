// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState, type RefObject } from 'react'
import type { FileContent } from '@shared/protocol'
import type { RenderedKind } from './FileBody'
import { useFileFind, type FileFind } from './fileFind'
import { usePageFind } from './pageFind'

interface Face {
  content: FileContent | undefined
  rk: RenderedKind | null
  raw: boolean
  preview: boolean
}

export interface ViewerFind {
  text: FileFind
  canFind: boolean
  lineFind: boolean
  pageOpen: boolean
  isOpen: boolean
  open(): void
  close(): void
}

export function useViewerFind({ content, rk, raw, preview }: Face, bodyRef: RefObject<HTMLElement | null>): ViewerFind {
  const [pageOpen, setPageOpen] = useState(false)
  const text = content?.kind === 'text' ? content.text : undefined
  useEffect(() => setPageOpen(false), [text])
  const isPage = rk === 'html' && preview
  const isCode = rk === 'html' ? !preview : rk == null || raw
  const codeFind = useFileFind(isCode ? text : undefined, bodyRef)
  const shownFind = usePageFind(bodyRef, isCode || isPage ? undefined : text)
  const find = isCode ? codeFind : shownFind
  if (text === undefined || isPage)
    return { text: find, canFind: false, lineFind: false, pageOpen, isOpen: pageOpen, open: () => setPageOpen(true), close: () => setPageOpen(false) }
  return { text: find, canFind: true, lineFind: isCode, pageOpen: false, isOpen: find.open, open: () => find.openWith(find.query), close: find.close }
}
