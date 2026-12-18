// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComposerBlock, DocSeg } from '../../store/types'
import { buildAgentChip, buildConvRef, buildFileRef, buildHashChip, buildRef, buildTermRef, convTagOf, termTagOf } from './tokens'

function segOf(el: HTMLElement): DocSeg {
  const d = el.dataset
  if (el.classList.contains('hash')) {
    return { k: 'hash', name: d.name ?? '', id: d.id || undefined, typed: el.classList.contains('typed') || undefined }
  }
  if (el.classList.contains('at') && el.classList.contains('agent')) return { k: 'agent', name: d.name ?? '' }
  if (el.classList.contains('fref')) return { k: 'fref', path: d.path ?? '', kind: d.kind === 'folder' ? 'folder' : 'file', root: d.root }
  if (el.classList.contains('iref')) return { k: 'ref', id: d.refId ?? '' }
  if (el.classList.contains('tref')) return { k: 'term', ...termTagOf(el) }
  if (el.classList.contains('cref')) return { k: 'conv', ...convTagOf(el) }
  return { k: 'text', text: el.textContent ?? '' }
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

function nodeOf(seg: DocSeg, byId: Map<string, ComposerBlock>): Node | null {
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
    case 'conv':
      return buildConvRef(seg)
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

export function insertLine(el: HTMLElement, kept: Range | null, token: HTMLElement): void {
  el.focus()
  let tail = el.lastChild
  while (tail instanceof Text && !tail.data) tail = tail.previousSibling
  if (tail?.nodeName === 'BR') tail.remove()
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
  const [before, after] = [side(false), side(true)]
  const nl = document.createTextNode('\n')
  const frag = document.createDocumentFragment()
  if (before && !before.endsWith('\n')) frag.append('\n')
  frag.append(token, nl)
  if (!after) frag.append(document.createElement('br'))
  at.insertNode(frag)
  const rest = nl.nextSibling
  if (rest instanceof Text && rest.data.startsWith(' ')) rest.data = rest.data.slice(1)
  const caret = document.createRange()
  caret.setStartAfter(nl)
  caret.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(caret)
}

export function focusEditor(el: HTMLElement): void {
  const inside = selectionIn(el)
  el.focus()
  if (!inside) caretToEnd(el)
}

function appendDoc(parent: Node, segs: DocSeg[], blocks: ComposerBlock[]): void {
  const byId = new Map(blocks.map((b) => [b.id, b]))
  for (const seg of segs) {
    const n = nodeOf(seg, byId)
    if (n) parent.appendChild(n)
  }
}

export function fillDoc(root: HTMLElement, segs: DocSeg[], blocks: ComposerBlock[]): void {
  root.textContent = ''
  appendDoc(root, segs, blocks)
  caretToEnd(root)
}

export function prependDoc(root: HTMLElement, segs: DocSeg[], blocks: ComposerBlock[], takeFocus = false): HTMLElement {
  const wrapper = landDoc(root, segs, blocks)
  if (takeFocus) focusEditor(root)
  return wrapper
}

function landDoc(root: HTMLElement, segs: DocSeg[], blocks: ComposerBlock[]): HTMLElement {
  const wrapper = document.createElement('span')
  wrapper.className = 'restored'
  appendDoc(wrapper, segs, blocks)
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
