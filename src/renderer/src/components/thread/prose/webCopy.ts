// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { toPlain } from './selection-format'
import { FORMULA, selectionBlocks } from './selection-model'

const COPYING = 'copying-links'

const touches = (range: Range, selector: string): boolean => [...document.querySelectorAll(selector)].some((el) => range.intersectsNode(el))
const touchesNamedLink = (range: Range): boolean => touches(range, 'a.wlink.named')
const touchesFormula = (range: Range): boolean => touches(range, FORMULA)

export function selectedText(sel: Selection): string {
  const range = sel.rangeCount ? sel.getRangeAt(0) : null
  if (range && touchesFormula(range)) return toPlain(selectionBlocks(range))
  if (!range || !touchesNamedLink(range)) return sel.toString()
  const root = document.documentElement
  root.classList.add(COPYING)
  const text = sel.toString()
  root.classList.remove(COPYING)
  return text
}

function onCopy(e: ClipboardEvent): void {
  const sel = document.getSelection()
  if (!sel?.rangeCount || sel.isCollapsed || !e.clipboardData) return
  const range = sel.getRangeAt(0)
  if (!touchesNamedLink(range) && !touchesFormula(range)) return
  e.clipboardData.setData('text/plain', selectedText(sel))
  e.preventDefault()
}

export function bindWebLinkCopy(): void {
  document.addEventListener('copy', onCopy)
}
