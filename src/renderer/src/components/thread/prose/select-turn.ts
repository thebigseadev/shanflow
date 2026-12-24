// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const WHOLE = '.turn.assist .content, .user-bubble, .aside-a'

const elementOf = (n: Node | null | undefined): Element | null =>
  n ? (n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement) : null

function wholeAt(n: Node | null | undefined): Element | null {
  const whole = elementOf(n)?.closest(WHOLE)
  return whole?.closest('.thread .col, .aside-a') ? whole : null
}

function selectInside(sel: Selection, whole: Element): void {
  const r = document.createRange()
  r.selectNodeContents(whole)
  const foot = whole.querySelector(':scope > .turn-foot')
  if (foot) r.setEndBefore(foot)
  sel.removeAllRanges()
  sel.addRange(r)
}

export function selectWhole(target: EventTarget | null): boolean {
  const sel = window.getSelection()
  if (!sel || (target instanceof Element && target.closest('[contenteditable="true"], input, textarea'))) return false
  const whole = wholeAt(sel.anchorNode)
  if (whole) selectInside(sel, whole)
  return !!whole
}

function coversColumnFromOutside(r: Range, whole: Element): boolean {
  const area = whole.closest('.thread .col') ?? whole
  if ((area.closest('.thread, .asides-panel') ?? area).contains(r.commonAncestorContainer)) return false
  return r.comparePoint(area, 0) === 0 && r.comparePoint(area, area.childNodes.length) === 0
}

export function endInAnswer(): void {
  const sel = window.getSelection()
  const answer = elementOf(sel?.anchorNode)?.closest('.aside-a')
  if (!sel || !answer || sel.focusOffset > 0 || answer.contains(sel.focusNode)) return
  if (sel.getRangeAt(0).endContainer === sel.focusNode) sel.extend(answer, answer.childNodes.length)
}

let lastWhole: Element | null = null

export function noteCaret(clicked = false): Element | null {
  const sel = window.getSelection()
  const r = sel?.rangeCount ? sel.getRangeAt(0) : null
  const whole = r ? wholeAt(r.startContainer) : null
  const inside = whole && whole === wholeAt(r!.endContainer) ? whole : null
  if (inside || clicked) lastWhole = inside
  return whole
}

export function followSelectAll(dragging: boolean): boolean {
  const sel = window.getSelection()
  if (noteCaret() || dragging || !sel?.rangeCount || !lastWhole?.isConnected || !coversColumnFromOutside(sel.getRangeAt(0), lastWhole)) return false
  selectInside(sel, lastWhole)
  return true
}
