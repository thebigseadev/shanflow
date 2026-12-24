// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComposerBlock, DocSeg } from '../../store/types'
export { showLiveWords, type LiveWords } from './dictation/live-words'
import { buildAgentChip, buildFileRef, buildHashChip, buildRef, buildTermRef, termTagOf } from './tokens'
import { boardRefTagOf, buildBoardRef, keepBoardRef, type BoardRefResolver } from './board-ref'

const SEG_OF: [selector: string, seg: (el: HTMLElement) => DocSeg][] = [
  ['.hash', (el) => ({ k: 'hash', name: el.dataset.name ?? '', id: el.dataset.id || undefined, typed: el.classList.contains('typed') || undefined })],
  ['.at.agent', (el) => ({ k: 'agent', name: el.dataset.name ?? '' })],
  ['.fref', ({ dataset: d }) => ({ k: 'fref', path: d.path ?? '', kind: d.kind === 'folder' ? 'folder' : 'file', root: d.root })],
  ['.iref', (el) => ({ k: 'ref', id: el.dataset.refId ?? '' })],
  ['.tref', (el) => ({ k: 'term', ...termTagOf(el) })],
  ['.bref', (el) => ({ k: 'board', ...boardRefTagOf(el) })]
]

function segOf(el: HTMLElement): DocSeg {
  const seg = SEG_OF.find(([selector]) => el.matches(selector))?.[1]
  return seg ? seg(el) : { k: 'text', text: el.textContent ?? '' }
}

export function snapshotDoc(root: HTMLElement): DocSeg[] {
  const segs: DocSeg[] = []
  const push = (seg: DocSeg): void => {
    const last = segs.at(-1)
    if (seg.k === 'text' && last?.k === 'text') last.text += seg.text
    else if (seg.k !== 'text' || seg.text) segs.push(seg)
  }
  const visit = (child: ChildNode): void => {
    if (child.nodeType === Node.TEXT_NODE) push({ k: 'text', text: child.textContent ?? '' })
    if (!(child instanceof HTMLElement)) return
    if (child.classList.contains('restored')) child.childNodes.forEach(visit)
    else if (child.tagName === 'BR') push({ k: 'text', text: child === root.lastChild ? '' : '\n' })
    else push(segOf(child))
  }
  root.childNodes.forEach(visit)
  return segs
}

function nodeOf(seg: DocSeg, byId: Map<string, ComposerBlock>, resolveBoard: BoardRefResolver): Node | null {
  switch (seg.k) {
    case 'text':
      return document.createTextNode(seg.text)
    case 'hash':
      return buildHashChip(seg)
    case 'agent':
      return buildAgentChip(seg.name)
    case 'fref':
      return buildFileRef(seg.path, seg.kind, seg.root)
    case 'ref': {
      const b = byId.get(seg.id)
      return b ? buildRef(b) : null
    }
    case 'term':
      return buildTermRef(seg)
    case 'board': {
      const look = resolveBoard(seg)
      return look ? buildBoardRef(look) : document.createTextNode('#' + String(seg.number))
    }
  }
}

const selectionIn = (root: HTMLElement): boolean => {
  const sel = window.getSelection()
  return !!sel?.rangeCount && root.contains(sel.getRangeAt(0).startContainer)
}

export function caretToEnd(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  sel.removeAllRanges()
  sel.addRange(range)
}

function textOf(r: Range): string {
  const f = r.cloneContents()
  f.querySelectorAll('br').forEach((b) => b.replaceWith('\n'))
  return f.textContent ?? ''
}

function keptSpot(el: HTMLElement, kept: Range | null): { at: Range; before: string; after: string } {
  const at = document.createRange()
  at.selectNodeContents(el)
  if (kept && el.contains(kept.endContainer)) at.setEnd(kept.endContainer, kept.endOffset)
  at.collapse(false)
  const side = (after: boolean): string => {
    const r = document.createRange()
    r.selectNodeContents(el)
    if (after) r.setStart(at.startContainer, at.startOffset)
    else r.setEnd(at.startContainer, at.startOffset)
    return textOf(r)
  }
  return { at, before: side(false), after: side(true) }
}

function caretPast(put: Text): void {
  const rest = put.nextSibling
  if (rest instanceof Text && rest.data.startsWith(' ')) rest.data = rest.data.slice(1)
  const caret = document.createRange()
  caret.setStartAfter(put)
  caret.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(caret)
}

export function insertWords(el: HTMLElement, kept: Range | null, tokens: HTMLElement[]): void {
  el.focus()
  const { at, before } = keptSpot(el, kept)
  const end = document.createTextNode('\u00a0')
  const frag = document.createDocumentFragment()
  if (/\S$/.test(before)) frag.append(' ')
  tokens.forEach((token, i) => frag.append(token, i < tokens.length - 1 ? '\u00a0' : end))
  at.insertNode(frag)
  caretPast(end)
}

export function insertLine(el: HTMLElement, kept: Range | null, token: HTMLElement): void {
  el.focus()
  let tail = el.lastChild
  while (tail instanceof Text && !tail.data) tail = tail.previousSibling
  if (tail?.nodeName === 'BR') tail.remove()
  const { at, before, after } = keptSpot(el, kept)
  const nl = document.createTextNode('\n')
  const frag = document.createDocumentFragment()
  if (before && !before.endsWith('\n')) frag.append('\n')
  frag.append(token, nl)
  if (!after) frag.append(document.createElement('br'))
  at.insertNode(frag)
  caretPast(nl)
}

export function focusEditor(el: HTMLElement): void {
  const inside = selectionIn(el)
  el.focus()
  if (!inside) caretToEnd(el)
}

function appendDoc(parent: Node, segs: DocSeg[], blocks: ComposerBlock[], resolveBoard: BoardRefResolver): void {
  const byId = new Map(blocks.map((b) => [b.id, b]))
  for (const seg of segs) {
    const n = nodeOf(seg, byId, resolveBoard)
    if (n) parent.appendChild(n)
  }
}

export function fillDoc(
  root: HTMLElement,
  segs: DocSeg[],
  blocks: ComposerBlock[],
  resolveBoard: BoardRefResolver = keepBoardRef
): void {
  root.textContent = ''
  appendDoc(root, segs, blocks, resolveBoard)
  caretToEnd(root)
}

export interface DocLanding {
  readonly takeFocus?: boolean | undefined
  readonly resolveBoard?: BoardRefResolver | undefined
}

export function prependDoc(root: HTMLElement, segs: DocSeg[], blocks: ComposerBlock[], landing: DocLanding = {}): HTMLElement {
  const { takeFocus = false, resolveBoard = keepBoardRef } = landing
  const wrapper = landDoc(root, segs, blocks, resolveBoard)
  if (takeFocus) focusEditor(root)
  return wrapper
}

function landDoc(root: HTMLElement, segs: DocSeg[], blocks: ComposerBlock[], resolveBoard: BoardRefResolver): HTMLElement {
  const wrapper = document.createElement('span')
  wrapper.className = 'restored'
  appendDoc(wrapper, segs, blocks, resolveBoard)
  if (!(root.textContent ?? '').trim()) {
    const caret = selectionIn(root)
    root.textContent = ''
    root.appendChild(wrapper)
    if (caret) caretToEnd(root)
    root.scrollTop = root.scrollHeight
    return wrapper
  }
  wrapper.appendChild(document.createTextNode('\n\n'))
  const before = root.scrollHeight
  root.insertBefore(wrapper, root.firstChild)
  const sel = window.getSelection()
  const r = sel?.rangeCount ? sel.getRangeAt(0) : null
  if (r?.startContainer === root && r.startOffset === 0) r.setStart(root, 1)
  if (r?.endContainer === root && r.endOffset === 0) r.setEnd(root, 1)
  root.scrollTop += root.scrollHeight - before
  return wrapper
}

export function takeBackRestored(wrapper: HTMLElement, nodes: ChildNode[]): void {
  wrapper.remove()
  for (const n of nodes) n.remove()
}

export function unwrapRestored(wrapper: HTMLElement): void {
  const parent = wrapper.parentNode
  if (!parent) return
  const sel = window.getSelection()
  const r = sel?.rangeCount ? sel.getRangeAt(0) : null
  const at = [...parent.childNodes].indexOf(wrapper)
  const map = (n: Node, o: number): [Node, number] => (n === wrapper ? [parent, at + o] : [n, o])
  const saved =
    r && (wrapper.contains(r.startContainer) || wrapper.contains(r.endContainer))
      ? { start: map(r.startContainer, r.startOffset), end: map(r.endContainer, r.endOffset) }
      : null
  wrapper.replaceWith(...wrapper.childNodes)
  if (!saved || !sel) return
  const range = document.createRange()
  range.setStart(...saved.start)
  range.setEnd(...saved.end)
  sel.removeAllRanges()
  sel.addRange(range)
}
