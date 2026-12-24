// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode, type RefObject } from 'react'
import type { LineRange } from '../../fileviewer/fileFind'
import type { Line } from '../../components/diff/diffTokens'
import type { FileModel } from './model'
import { findingRow, hitClasses, slotRows, tickRows, type FindingTick, type ReaderFinding } from './findings'
import type { Row } from './rows'
import { placeAt, placeY, type Place, type Tops } from './geometry'

export interface ViewNav {
  toChange: (b: number) => void
  toRow: (key: number) => void
  keepPlace: () => void
}

export interface ViewProps {
  model: FileModel
  tok: (text: string) => Line
  wrap: boolean
  cur: number
  onCur: (b: number) => void
  openAt?: ((n: number) => void) | undefined
  onFold: (key: string, count: number) => void
  marks: Map<number, LineRange[]> | undefined
  navRef: MutableRefObject<ViewNav | null>
  placeRef: MutableRefObject<Place | null>
  wentRef: MutableRefObject<string | null>
  findings?: ViewFindings | undefined
}

export interface ViewFindings {
  items: ReaderFinding[]
  curId?: string | undefined
  onPick: (id: string) => void
  scrollKey: string | null
  hidden: boolean
  slot?: ((f: ReaderFinding, cur: boolean) => ReactNode) | undefined
}

export function useKeepPlace(
  { placeRef, wrap }: Pick<ViewProps, 'placeRef' | 'wrap'>,
  rows: Row[],
  topsRef: { current: Tops },
  paneRef: RefObject<HTMLElement | null>
): { keepPlace: () => void; holdPlace: () => void } {
  const openedAt = useRef<number | null>(null)
  const save = (): void => {
    const y = paneRef.current!.scrollTop
    if (y !== openedAt.current || !placeRef.current) placeRef.current = placeAt(rows, topsRef.current, y)
  }
  const close = useEffectEvent(save)
  const restore = (): void => {
    if (!placeRef.current) return
    paneRef.current!.scrollTop = placeY(rows, topsRef.current, placeRef.current) ?? 0
    openedAt.current = paneRef.current!.scrollTop
  }
  const open = useEffectEvent(restore)
  useLayoutEffect(() => open(), [wrap])
  useLayoutEffect(() => () => close(), [])
  useLayoutEffect(() => () => void (openedAt.current = null), [rows])
  const holdPlace = (): void => void (paneRef.current!.scrollTop === openedAt.current && restore())
  return { keepPlace: save, holdPlace }
}

export function scrollPaneTo(pane: HTMLElement, y: number): void {
  pane.scrollTop = Math.max(0, y - pane.clientHeight * 0.3)
}

export function stripClick(
  e: React.MouseEvent<HTMLElement>,
  pane: HTMLElement | null,
  on: { go: (b: number) => void; lead: () => void; find?: ((id: string) => void) | undefined }
): void {
  const tick = (e.target as HTMLElement).closest('[data-find]') as HTMLElement | null
  if (tick && on.find) return on.find(tick.dataset['find']!)
  const mark = (e.target as HTMLElement).closest('[data-go]') as HTMLElement | null
  if (mark) return on.go(Number(mark.dataset['go']))
  if (!pane) return
  const box = e.currentTarget.getBoundingClientRect()
  const y = ((e.clientY - box.top) / box.height) * pane.scrollHeight
  on.lead()
  pane.scrollTop = Math.max(0, y - pane.clientHeight / 2)
}

export function useFrame(fn: () => void): () => void {
  const fnRef = useRef(fn)
  fnRef.current = fn
  const queued = useRef(0)
  useEffect(
    () => () => {
      cancelAnimationFrame(queued.current)
      queued.current = 0
    },
    []
  )
  return useCallback(() => {
    if (queued.current) return
    queued.current = requestAnimationFrame(() => {
      queued.current = 0
      fnRef.current()
    })
  }, [])
}

export function useFindingMarks(
  rows: Row[],
  f: ViewFindings | undefined,
  toRow: (row: number) => void,
  wentRef: ViewProps['wentRef']
): { hits: Map<number, string> | undefined; ticks: FindingTick[] | undefined; below: Map<number, ReactNode> | undefined } {
  const items = f?.items
  const curId = f?.curId
  const slot = f && !f.hidden ? f.slot : undefined
  const hits = useMemo(() => items && hitClasses(rows, items, curId), [rows, items, curId])
  const ticks = useMemo(() => items && tickRows(rows, items, curId), [rows, items, curId])
  const below = useMemo(() => {
    if (!items || !slot) return undefined
    const out = new Map<number, ReactNode>()
    for (const [row, fs] of slotRows(rows, items)) {
      const nodes = fs.map((x) => slot(x, x.id === curId)).filter((n) => n != null)
      if (nodes.length) out.set(row, nodes)
    }
    return out
  }, [rows, items, curId, slot])
  const key = f?.scrollKey ?? null
  useLayoutEffect(() => {
    const cur = items?.find((x) => x.id === curId)
    if (!key) wentRef.current = null
    if (!key || wentRef.current === key || !cur) return
    wentRef.current = key
    const row = findingRow(rows, cur)
    requestAnimationFrame(() => toRow(row))
  })
  return { hits, ticks, below }
}
