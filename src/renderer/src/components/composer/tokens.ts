// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ConversationTag } from '@shared/conversation-ref'
import type { ComposerBlock, TerminalTag } from '../../store/types'
import { PICTURE_SVG } from '../icons/picture'
import { encodeWire, type WirePiece } from '../lib/user-wire'
import { frefShown } from './folder-name'
import { getT } from '../../i18n'

const OPEN = '\uE000'
const CLOSE = '\uE001'
export const REF_RE = /\uE000([^\uE001]+)\uE001/g
export const refSentinel = (id: string): string => `${OPEN}${id}${CLOSE}`

const REF_SVG = {
  file: '<svg viewBox="0 0 16 16" stroke-width="1.4"><path d="M3 2h7l3 3v9H3V2z"/><path d="M10 2v3h3"/></svg>',
  folder: '<svg viewBox="0 0 16 16" stroke-width="1.4"><path d="M2 4.5h4.5l1.5 2H14v7H2v-9z"/></svg>'
}

function nameToken(span: HTMLElement, label: string): void {
  span.setAttribute('role', 'img')
  span.setAttribute('aria-label', getT()('composer.token.removable', { label }))
}

export function buildHashChip(chip: { name: string; id?: string | undefined; typed?: boolean | undefined }): HTMLElement {
  const span = document.createElement('span')
  span.className = chip.typed ? 'hash typed' : 'hash'
  span.contentEditable = 'false'
  span.dataset.name = chip.name
  if (chip.id) span.dataset.id = chip.id
  nameToken(span, getT()('composer.token.mention', { name: chip.name }))
  span.textContent = `#${chip.name}`
  return span
}

export function buildAgentChip(name: string): HTMLElement {
  const span = document.createElement('span')
  span.className = 'at agent'
  span.contentEditable = 'false'
  span.dataset.name = name
  nameToken(span, getT()('composer.token.agent', { name }))
  span.textContent = `/${name}`
  return span
}

export function buildFileRef(path: string, kind: 'file' | 'folder', root?: string): HTMLElement {
  const span = document.createElement('span')
  span.className = 'fref'
  span.contentEditable = 'false'
  span.dataset.path = path
  span.dataset.kind = kind
  if (root) span.dataset.root = root
  const shown = frefShown(path, root)
  nameToken(span, getT()(kind === 'folder' ? 'composer.token.folder' : 'composer.token.file', { path: shown }))
  span.innerHTML = REF_SVG[kind]
  const n = document.createElement('span')
  n.className = 'n'
  const clean = shown.replace(/\/+$/, '')
  const cut = clean.lastIndexOf('/')
  if (cut >= 0) {
    const dir = document.createElement('span')
    dir.className = 'dir'
    dir.textContent = clean.slice(0, cut + 1)
    n.appendChild(dir)
  }
  n.appendChild(document.createTextNode(clean.slice(cut + 1) + (kind === 'folder' ? '/' : '')))
  span.appendChild(n)
  return span
}

export interface RefLabel {
  glyph?: string | undefined
  slot: string
  slotKind: 'nm' | 'prev'
  count: string
}

const lineCount = (text: string): number => text.split('\n').length

export function refLabel(b: ComposerBlock): RefLabel {
  if (b.kind === 'media') {
    const m = b.media
    const dims = m?.width && m?.height ? `${m.width}×${m.height}` : (m?.mediaType ?? 'file')
    const name = m?.file?.name ?? m?.held?.name
    return {
      slot: name ?? dims,
      slotKind: name ? 'nm' : 'prev',
      count: byteLabel(m?.file?.size ?? m?.held?.size ?? m?.bytes ?? 0)
    }
  }
  const first = (b.text.split('\n').find((l) => l.trim()) ?? '').trim()
  if (b.kind === 'quote') {
    const more = lineCount(b.text) - 1
    return { slot: first, slotKind: 'prev', count: more > 0 ? getT()('composer.ref.more', { count: more }) : '' }
  }
  return { glyph: '≣', slot: first, slotKind: 'prev', count: getT()('composer.ref.lines', { count: String(lineCount(b.text)) }) }
}

export function byteLabel(n: number): string {
  if (n < 1024) return `· ${n} B`
  if (n < 1024 * 1024) return `· ${Math.round(n / 1024)} KB`
  return `· ${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function paintRef(span: HTMLElement, b: ComposerBlock): HTMLElement {
  const { glyph, slot, slotKind, count } = refLabel(b)
  span.className = 'iref'
  span.contentEditable = 'false'
  span.dataset.refId = b.id
  span.dataset.refKind = b.kind
  const named = `${slot} ${count.replace('· ', '')}`
  nameToken(span, (b.kind === 'quote' ? getT()('composer.token.quote', { named }) : named).trim())
  span.textContent = ''
  for (const [cls, txt] of [
    ['g', b.kind === 'quote' ? '' : glyph],
    [slotKind, slot],
    ['ct', count]
  ] as const) {
    if (txt === '') continue
    const s = document.createElement('span')
    s.className = cls
    if (txt === undefined) s.innerHTML = PICTURE_SVG
    else s.textContent = txt
    span.appendChild(s)
  }
  span.appendChild(removeButton())
  return span
}

function removeButton(): HTMLButtonElement {
  const x = document.createElement('button')
  x.type = 'button'
  x.className = 'x'
  x.tabIndex = -1
  x.dataset.tip = getT()('common.remove')
  x.setAttribute('aria-label', getT()('common.remove'))
  x.innerHTML = '<svg viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6"/></svg>'
  return x
}

export const buildRef = (b: ComposerBlock): HTMLElement =>
  paintRef(document.createElement('span'), b)

export function buildTermRef(tag: TerminalTag): HTMLElement {
  const span = document.createElement('span')
  span.className = 'tref'
  span.contentEditable = 'false'
  span.dataset.terminalId = tag.terminalId
  span.dataset.name = tag.name
  nameToken(span, getT()('composer.token.terminal', { name: tag.name }))
  for (const [cls, txt] of [
    ['g', '>_'],
    ['nm', tag.name]
  ] as const) {
    const s = document.createElement('span')
    s.className = cls
    s.textContent = txt
    span.appendChild(s)
  }
  span.appendChild(removeButton())
  return span
}

export function buildConvRef(tag: ConversationTag): HTMLElement {
  const span = document.createElement('span')
  span.className = 'cref'
  span.contentEditable = 'false'
  span.dataset.sessionId = tag.sessionId
  span.dataset.title = tag.title
  nameToken(span, getT()('composer.token.conversation', { name: tag.title }))
  const g = document.createElement('span')
  g.className = 'g'
  g.textContent = '@'
  const nm = document.createElement('span')
  nm.className = 'nm'
  nm.textContent = tag.title
  span.append(g, nm, removeButton())
  return span
}

export const convTagOf = (el: HTMLElement): ConversationTag => ({
  sessionId: el.dataset.sessionId ?? '',
  title: el.dataset.title ?? ''
})

export const termTagOf = (el: HTMLElement): TerminalTag => ({
  terminalId: el.dataset.terminalId ?? '',
  name: el.dataset.name ?? ''
})

export function hydrateRefs(
  root: HTMLElement,
  text: string,
  byId: Map<string, ComposerBlock>
): void {
  let last = 0
  for (const m of text.matchAll(REF_RE)) {
    const at = m.index ?? 0
    if (at > last) root.appendChild(document.createTextNode(text.slice(last, at)))
    const b = byId.get(m[1] as string)
    if (b) root.appendChild(buildRef(b))
    last = at + m[0].length
  }
  if (last < text.length) root.appendChild(document.createTextNode(text.slice(last)))
}

export function expandRefs(text: string, byId: Map<string, ComposerBlock>): string {
  const pieces = text.split(REF_RE).flatMap((part, i): WirePiece[] => {
    if (i % 2 === 0) return [part]
    const b = byId.get(part)
    if (!b) return []
    return [b.kind === 'media' ? { k: 'image', slot: refLabel(b).slot } : { k: b.kind, text: b.text }]
  })
  return encodeWire(pieces)
}

export function stripUnknownRefs(text: string, known: Set<string>): string {
  return text.replace(REF_RE, (m, id: string) => (known.has(id) ? m : ''))
}

export const refIdsIn = (text: string): string[] =>
  [...text.matchAll(REF_RE)].map((m) => m[1] as string)
