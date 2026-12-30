// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FileContent, InlineDoc } from '@shared/protocol'
import { isComposing, isEditableTarget } from '../components/lib/keyboard'
import { trace } from '../components/lib/trace'
import { inlineContent, renderedKind, type RenderedKind } from './FileBody'
import { useFileFind, type FileFind } from './fileFind'
import { useFileStale } from './useFileStale'
import { usePageFind } from './pageFind'

const log = trace('fileviewer')
const PAGE_FINDS = new Set<RenderedKind | null>(['markdown', 'csv', 'json'])

export function readerFindKey(e: React.KeyboardEvent<HTMLElement>, f: FileFind): void {
  if (e.defaultPrevented || isComposing(e) || document.querySelector('.vm.open')) return
  if (!f.open) return typeToFind(e, f)
  if (e.key === 'Enter') {
    if (e.target !== e.currentTarget) return
    e.preventDefault()
    e.shiftKey ? f.prev() : f.next()
    return
  }
  if (e.key !== 'Escape') return
  e.preventDefault()
  f.close()
  e.currentTarget.focus({ preventScroll: true })
}

export function typeToFind(e: React.KeyboardEvent, f: FileFind): void {
  if (isEditableTarget(e.target) || e.key.length !== 1 || e.key === ' ') return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  e.preventDefault()
  f.openWith(e.key)
}

function useReaderFind(
  content: FileContent | undefined,
  rk: RenderedKind | null,
  lineFind: boolean,
  bodyRef: React.RefObject<HTMLDivElement | null>
): { find: FileFind; canFind: boolean } {
  const text = content?.kind === 'text' ? content.text : undefined
  const pageText = !lineFind && PAGE_FINDS.has(rk) ? text : undefined
  const codeFind = useFileFind(lineFind ? text : undefined, bodyRef)
  const pageFind = usePageFind(bodyRef, pageText)
  return { find: lineFind ? codeFind : pageFind, canFind: lineFind || pageText !== undefined }
}

export interface FileReader {
  path: string
  content: FileContent | undefined
  raw: boolean
  setRaw: (v: boolean) => void
  preview: boolean
  setPreview: (v: boolean) => void
  rk: RenderedKind | null
  isHtml: boolean
  isCode: boolean
  find: FileFind
  canFind: boolean
  lineFind: boolean
  bodyRef: React.RefObject<HTMLDivElement | null>
  wrap: boolean
  toggleWrap: () => void
  canWrap: boolean
  stale: boolean
  reload: () => void
}

export function useFileReader(
  path: string,
  line?: number | undefined,
  inline?: InlineDoc | undefined,
  opened?: { rendered?: boolean | undefined } | undefined
): FileReader {
  const [content, setContent] = useState<FileContent>()
  const [raw, setRaw] = useState(false)
  const inlineText = inline?.text
  const inlineData = inline?.dataUrl
  const reply = inline?.reply
  const handed = inlineText !== undefined || inlineData !== undefined
  const asPage = !handed && line === undefined
  const [preview, setPreview] = useState(asPage)
  const [wrapPick, setWrapPick] = useState<boolean | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setPreview(opened?.rendered ?? asPage)
    if (opened?.rendered !== undefined) setRaw(!opened.rendered)
  }, [opened, path, asPage])

  useEffect(() => {
    if (!handed) return
    log('glance-inline', { path, bytes: (inlineText ?? inlineData ?? '').length })
    setContent(inlineContent(path, { text: inlineText, dataUrl: inlineData, reply }))
  }, [path, handed, inlineText, inlineData, reply])

  useEffect(() => {
    if (handed) return
    let cancelled = false
    setContent(undefined)
    log('glance-open', { path, line })
    window.api
      .readFile(path, line)
      .then((c) => {
        if (cancelled) return
        log('glance-load', { path, kind: c.kind })
        setContent(c)
      })
      .catch((err) => log.error('glance-load', { path, err: String(err) }))
    return () => {
      cancelled = true
    }
  }, [path, line, handed])

  const watch = useFileStale(handed ? undefined : path)
  const reload = (): void => {
    watch.clear()
    window.api
      .readFile(path)
      .then((c) => setContent((prev) => (prev?.path === c.path ? c : prev)))
      .catch((err) => log.error('glance-reload', { path, err: String(err) }))
  }

  const rk = renderedKind(content, path)
  const isHtml = rk === 'html'

  const isCode =
    content?.kind === 'text' &&
    rk !== 'markdown' &&
    (rk == null || (isHtml && !preview) || (!isHtml && raw))
  const lineFind = isCode || (rk === 'markdown' && raw)
  const { find, canFind } = useReaderFind(content, rk, lineFind, bodyRef)

  const wrap = wrapPick ?? rk === 'markdown'

  return {
    path,
    content,
    raw,
    setRaw,
    preview,
    setPreview,
    rk,
    isHtml,
    isCode,
    find,
    canFind,
    lineFind,
    bodyRef,
    wrap,
    toggleWrap: () => setWrapPick(!wrap),
    canWrap: isCode || (rk === 'markdown' && raw),
    stale: watch.stale,
    reload
  }
}
