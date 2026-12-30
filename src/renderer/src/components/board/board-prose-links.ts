// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { BoardNamed } from '@shared/protocol'
import type { MdastNode } from '../thread/prose/remark-chat-breaks'
import { detectPaths, scanUserText } from '../thread/prose/userText'
import { useBoardHost } from './board-host'
import { useBoardFound, type BoardFound } from './item/board-item-found'

const HASH = /\b[0-9a-f]{7,40}\b/g
const MARKS = /\*+|`+|~~|\]\(/g
const NONE: readonly BoardNamed[] = []
const slashed = (path: string): string => path.replaceAll('\\', '/')

function listedFile(raw: string, found: readonly BoardFound[]): BoardNamed | undefined {
  const file = found.find(({ kind, path, inFolder }) => kind === 'file' && path && !inFolder && `/${slashed(path)}`.endsWith(`/${slashed(raw)}`))
  return file && { word: raw, path: file.path }
}

export function useBoardNamed(text: string): readonly BoardNamed[] {
  const { projectId } = useBoardHost()
  const [named, setNamed] = useState(NONE)
  const found = useBoardFound()
  const paths = detectPaths(text.replace(MARKS, ' ')).map(({ raw }) => raw)
  const words = [...new Set([...paths, ...(text.match(HASH) ?? [])])].join('\n')
  useEffect(() => {
    if (!projectId || !words) return
    let live = true
    void window.api.boardNamed(projectId, words.split('\n')).then((next) => live && setNamed(next))
    return () => {
      live = false
    }
  }, [projectId, words])
  return [...named, ...paths.flatMap((raw) => listedFile(raw, found) ?? [])]
}

interface LinkNode extends Omit<MdastNode, 'children'> {
  url?: string
  data?: object
  children?: LinkNode[]
}

type Place = { start: number; end: number; url: string }

function placesIn(text: string): Place[] {
  const marks = scanUserText(text, new Map(), []).flatMap((mark): Place[] => {
    if (mark.kind === 'url') return [{ start: mark.start, end: mark.end, url: mark.href }]
    return mark.kind === 'path' ? [{ start: mark.start, end: mark.end, url: mark.raw }] : []
  })
  const hashes = [...text.matchAll(HASH)]
    .map(({ 0: url, index: start }): Place => ({ start, end: start + url.length, url }))
    .filter((hash) => !marks.some((mark) => hash.start < mark.end && mark.start < hash.end))
  return [...marks, ...hashes].sort((a, b) => a.start - b.start)
}

const bareLink = (url: string, child: LinkNode): LinkNode => ({ type: 'link', url, data: { hProperties: { 'data-bare': '' } }, children: [child] })

function linked(node: LinkNode): LinkNode[] {
  const { type, value = '' } = node
  if (type === 'link' || type === 'linkReference') return [node]
  if (type !== 'text' && type !== 'inlineCode') {
    if (node.children) node.children = node.children.flatMap(linked)
    return [node]
  }
  const places = placesIn(value)
  if (type === 'inlineCode') return places.length === 1 && places[0]!.url === value ? [bareLink(value, node)] : [node]
  const parts: LinkNode[] = []
  let at = 0
  for (const { start, end, url } of places) {
    parts.push({ type, value: value.slice(at, start) }, bareLink(url, { type, value: value.slice(start, end) }))
    at = end
  }
  return [...parts, { type, value: value.slice(at) }]
}

export const remarkBoardLinks = () => (tree: LinkNode): void => void linked(tree)
