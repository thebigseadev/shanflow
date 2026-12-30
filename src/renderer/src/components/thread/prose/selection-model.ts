// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { leafName } from '../../lib/uniqueSuffix'
import { classifyMdUrl } from './fileLink'
import { isBareLink } from './webName'

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'br' }
  | { t: 'cellBreak' }
  | { t: 'code'; v: string }
  | { t: 'formula'; v: string }
  | { t: 'lineNumber'; v: string }
  | { t: 'strong' | 'em' | 'del'; c: Inline[] }
  | { t: 'link'; href: string; bare: boolean; c: Inline[] }

export interface ListItem {
  task?: boolean | undefined
  blocks: Block[]
}

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'code'; lang: string; v: string }
  | { t: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { t: 'table'; rows: Inline[][][] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'hr' }

type Clip = Range | null

const SKIP = [
  'button',
  'svg',
  'input',
  'iframe',
  '[aria-hidden="true"]',
  '[hidden]',
  '[data-footnote-backref]',
  '[data-footnotes] > h2',
  '.turn-foot',
  '.prompt-acts',
  '.pc-imgs',
  '.from-tag',
  '.act-status',
  '.act-elapsed',
  '.act-stat',
  '.act-fail',
  '.act-run',
  '.act-out',
  '.sub-stat',
  '.grp-stat',
  '.er-stat',
  '.term-tools',
  '.act-cmd-sig',
  '.mmd-tools',
  '.hs-strip',
  '.wlink .full',
  '.act.think > .act-h'
].join(', ')
const LABEL = '.act-h, .grp-row, .sub-head'
const OUTPUT = '.act-box, .act-msg'
const BLOCKS = new Set(['DIV', 'SECTION', 'ARTICLE', 'DETAILS', 'SUMMARY', 'FIGURE', 'OL', 'UL', 'LI', 'TABLE', 'P', 'PRE', 'BLOCKQUOTE', 'HR'])
const MARKS: Record<string, 'strong' | 'em' | 'del'> = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', DEL: 'del', S: 'del' }

function meets(n: Node, r: Clip): boolean {
  if (!r) return true
  if (!r.intersectsNode(n)) return false
  const own = document.createRange()
  own.selectNodeContents(n)
  return r.compareBoundaryPoints(Range.START_TO_END, own) > 0 && r.compareBoundaryPoints(Range.END_TO_START, own) < 0
}
export const FORMULA = '[data-formula]'
const formulaOf = (el: Element): Inline => ({ t: 'formula', v: el.getAttribute('data-formula')! })
const isBlock = (el: Element): boolean => BLOCKS.has(el.tagName) || /^H[1-6]$/.test(el.tagName)

function sliceText(n: Text, r: Clip): string {
  if (!r) return n.data
  const start = r.startContainer === n ? r.startOffset : 0
  return n.data.slice(start, r.endContainer === n ? r.endOffset : n.data.length)
}

function textOf(el: Node, r: Clip = null): string {
  let out = ''
  for (const n of el.childNodes) {
    if (!meets(n, r)) continue
    if (n.nodeType === Node.TEXT_NODE) out += sliceText(n as Text, r)
    else if (n.nodeType === Node.ELEMENT_NODE && !(n as Element).matches(SKIP)) {
      const inner = textOf(n, r)
      out += inner && out && !out.endsWith('\n') && isBlock(n as Element) ? `\n${inner}` : inner
    }
  }
  return out
}

function pushText(out: Inline[], s: string): void {
  const text = out.at(-1)?.t === 'br' ? s.replace(/^\n/, '') : s
  text.split('\n').forEach((line, i) => {
    if (i > 0) out.push({ t: 'br' })
    if (!line) return
    const last = out.at(-1)
    if (last?.t === 'text') last.v += line
    else out.push({ t: 'text', v: line })
  })
}

const inCell = (el: Element): boolean => !!el.closest('td, th')

function wordsOf(n: Text, r: Clip, out: Inline[]): void {
  const s = sliceText(n, r)
  if (!inCell(n.parentElement!)) return pushText(out, s)
  s.split(/<br\s*\/?>/i).forEach((part, i) => {
    if (i > 0) out.push({ t: 'cellBreak' })
    pushText(out, part)
  })
}

function linkOf(el: Element, r: Clip, out: Inline[]): void {
  const name = el.querySelector(':scope > .n')
  const c = name ? [{ t: 'text', v: textOf(name) } as Inline] : inlines(el, r)
  const href = el.getAttribute('href') ?? ''
  if (classifyMdUrl(href).kind === 'web') {
    const words = el.querySelector(':scope > .full') ?? name ?? el
    return void out.push({ t: 'link', href, bare: isBareLink(words.textContent, href), c })
  }
  const line = el.querySelector(':scope > .ln[data-in-words]')
  out.push(...c, ...(line ? [{ t: 'lineNumber', v: line.textContent } as Inline] : []))
}

function pictureOf(el: Element, out: Inline[]): void {
  if (el.tagName !== 'IMG') return pushText(out, textOf(el).trim())
  const img = el as HTMLImageElement
  const src = img.getAttribute('src') ?? ''
  const url = classifyMdUrl(src)
  if (url.kind === 'web') out.push({ t: 'link', href: src, bare: !img.alt, c: [{ t: 'text', v: img.alt || src }] })
  else pushText(out, img.alt || (url.kind === 'file' ? leafName(url.path) : ''))
}

function inlineOf(n: Node, r: Clip, out: Inline[]): void {
  if (!meets(n, r)) return
  if (n.nodeType === Node.TEXT_NODE) return wordsOf(n as Text, r, out)
  if (n.nodeType !== Node.ELEMENT_NODE) return
  const el = n as Element
  if (el.matches(SKIP)) return
  if (el.matches(FORMULA)) return void out.push(formulaOf(el))
  if (el.tagName === 'BR') return void out.push({ t: inCell(el) ? 'cellBreak' : 'br' })
  if (el.matches('img, .img-ref')) return pictureOf(el, out)
  if (el.tagName === 'A' || el.matches('.fref')) return linkOf(el, r, out)
  if (el.tagName === 'CODE') return void out.push({ t: 'code', v: textOf(el, r) })
  const mark = MARKS[el.tagName]
  if (mark) return void out.push({ t: mark, c: inlines(el, r) })
  for (const c of el.childNodes) inlineOf(c, r, out)
}

function trimmed(c: Inline[]): Inline[] {
  const out = [...c]
  while (out[0]?.t === 'br') out.shift()
  while (out.at(-1)?.t === 'br') out.pop()
  const first = out[0]
  if (first?.t === 'text') out[0] = { t: 'text', v: first.v.replace(/^\s+/, '') }
  const last = out.at(-1)
  if (last?.t === 'text') out[out.length - 1] = { t: 'text', v: last.v.replace(/\s+$/, '') }
  return out.filter((x) => x.t !== 'text' || x.v)
}

function inlines(el: Node, r: Clip): Inline[] {
  const out: Inline[] = []
  for (const c of el.childNodes) inlineOf(c, r, out)
  return trimmed(out)
}

const para = (c: Inline[]): Block[] => (c.length ? [{ t: 'p', c }] : [])

function codeBlock(pre: Element): Block {
  const lang = /language-([\w-]+)/.exec(pre.querySelector('code')?.className ?? '')?.[1] ?? ''
  return { t: 'code', lang, v: textOf(pre).replace(/\n$/, '') }
}

function list(el: Element, r: Clip): Block {
  const lis = [...el.children].filter((li) => li.tagName === 'LI')
  const shown = lis.filter((li) => meets(li, r))
  const items = shown.flatMap((li): ListItem[] => {
    const box = li.querySelector<HTMLInputElement>(':scope > input[type=checkbox], :scope > p > input[type=checkbox]')
    const blocks = blocksOf(li, r)
    return blocks.length ? [{ ...(box ? { task: box.checked } : {}), blocks }] : []
  })
  const start = Number(el.getAttribute('start') ?? 1) + Math.max(0, lis.indexOf(shown[0]!))
  return { t: 'list', ordered: el.tagName === 'OL', start, items }
}

function table(el: Element, r: Clip): Block {
  const cells = (tr: Element): Inline[][] => [...tr.children].map((td) => inlines(td, null))
  const head = el.querySelector('thead tr')
  const body = [...el.querySelectorAll('tbody tr')].filter((tr) => meets(tr, r))
  return { t: 'table', rows: [...(head ? [cells(head)] : []), ...body.map(cells)] }
}

function appBlock(el: Element): Block[] | null {
  if (el.matches(FORMULA)) return para([formulaOf(el)])
  const src = el.getAttribute('data-src')
  if (src !== null) return [{ t: 'code', lang: el.getAttribute('data-lang') ?? '', v: src.replace(/\n$/, '') }]
  if (el.matches('.code-block')) return [codeBlock(el.querySelector('pre') ?? el)]
  if (el.matches(LABEL)) return para(trimmed([{ t: 'text', v: textOf(el).replace(/\s+/g, ' ') }]))
  if (!el.matches(OUTPUT)) return null
  const v = textOf(el).replace(/\n+$/, '')
  return v.trim() ? [{ t: 'code', lang: '', v }] : []
}

const nonEmpty = (b: Block): Block[] => (b.t === 'list' && !b.items.length ? [] : [b])

const BY_TAG: Record<string, (el: Element, r: Clip) => Block[]> = {
  P: (el, r) => para(inlines(el, r)),
  UL: (el, r) => nonEmpty(list(el, r)),
  OL: (el, r) => nonEmpty(list(el, r)),
  PRE: (el) => appBlock(el.firstElementChild ?? el) ?? [codeBlock(el)],
  TABLE: (el, r) => [table(el, r)],
  BLOCKQUOTE: (el, r) => [{ t: 'quote', blocks: blocksOf(el, r) }],
  HR: () => [{ t: 'hr' }]
}

function blockOf(el: Element, r: Clip): Block[] {
  if (el.matches(SKIP)) return []
  const own = appBlock(el)
  if (own) return own
  const h = /^H([1-6])$/.exec(el.tagName)
  const c = h ? inlines(el, r) : []
  if (h) return c.length ? [{ t: 'h', level: Number(h[1]), c }] : []
  return (BY_TAG[el.tagName] ?? blocksOf)(el, r)
}

function blocksOf(parent: Node, r: Clip): Block[] {
  const out: Block[] = []
  let run: Inline[] = []
  const flush = (): void => {
    out.push(...para(trimmed(run)))
    run = []
  }
  for (const n of parent.childNodes) {
    if (!meets(n, r)) continue
    if (n.nodeType === Node.ELEMENT_NODE && isBlock(n as Element)) {
      flush()
      out.push(...blockOf(n as Element, r))
    } else inlineOf(n, r, run)
  }
  flush()
  return out
}

const ROOT = '.turn, .aside-a, .fv-md, .mag-content'

function commonElement(range: Range): Element {
  const common = range.commonAncestorContainer
  return common.nodeType === Node.ELEMENT_NODE ? (common as Element) : common.parentElement!
}

export const inEnlargedReply = (range: Range): boolean => !!commonElement(range).closest('[data-reply]')

export const contentBlocks = (el: Element): Block[] => blocksOf(el, null)

export function selectionBlocks(range: Range): Block[] {
  const el = commonElement(range)
  return blocksOf(el.closest(ROOT) ?? el.closest(FORMULA)?.parentElement ?? el, range)
}

const CODE = 'pre, code, .act-box, .act-msg'

export function codeAlone(range: Range): boolean {
  const at = (n: Node): Element | null => (n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement)?.closest(CODE) ?? null
  const start = at(range.startContainer)
  return !!start && start === at(range.endContainer)
}
