// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { copyText } from '../../lib/clipboard'
import { toHtml, toMarkdown, toPlain } from './selection-format'
import { codeAlone, selectionBlocks } from './selection-model'
import { selectedText } from './webCopy'

export type CopyFormat = 'formatted' | 'markdown' | 'plain'

export interface SelectionFormats {
  markdown: string
  plain: string
  html: string
}

export function selectionFormats(range: Range): SelectionFormats | null {
  const blocks = selectionBlocks(range)
  return blocks.length ? { markdown: toMarkdown(blocks), plain: toPlain(blocks), html: toHtml(blocks) } : null
}

export function plainSelection(sel: Selection): string {
  const range = sel.getRangeAt(0)
  return (!codeAlone(range) && selectionFormats(range)?.plain) || selectedText(sel)
}

async function copyFormatted({ markdown, html }: SelectionFormats): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return copyText(markdown)
  try {
    const part = (text: string, type: string): Blob => new Blob([text], { type })
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': part(markdown, 'text/plain'), 'text/html': part(html, 'text/html') })])
    return true
  } catch {
    return copyText(markdown)
  }
}

export function copySelection(range: Range, format: CopyFormat, text: string): Promise<boolean> {
  const f = selectionFormats(range)
  if (!f) return copyText(text)
  return format === 'formatted' ? copyFormatted(f) : copyText(f[format])
}
