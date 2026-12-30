// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Block, Inline, ListItem } from './selection-model'

const MD_MARK = { strong: '**', em: '_', del: '~~' } as const
const HTML_TAG = { strong: 'strong', em: 'em', del: 'del' } as const

const escapeMd = (s: string): string =>
  s.replace(/[\\`]/g, '\\$&').replace(/\*(?=\S)|(?<=\S)\*/g, '\\*').replace(/(?<!\w)_(?=\S)|(?<=\S)_(?!\w)/g, '\\_')
const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const indent = (s: string, pad: string): string => s.replace(/\n(?=.)/g, `\n${pad}`)
const fence = (v: string): string => '`'.repeat(Math.max(3, ...(v.match(/`+/g) ?? []).map((m) => m.length + 1)))

function codeSpan(v: string): string {
  const ticks = '`'.repeat(Math.max(1, ...(v.match(/`+/g) ?? []).map((m) => m.length + 1)))
  return ticks.length > 1 ? `${ticks} ${v} ${ticks}` : `${ticks}${v}${ticks}`
}

function sameAddress(href: string, c: Inline[]): boolean {
  return c.length === 1 && c[0]!.t === 'text' && c[0]!.v === href
}

function mdInline(c: Inline[]): string {
  return c
    .map((x) => {
      if (x.t === 'text') return escapeMd(x.v)
      if (x.t === 'lineNumber') return ''
      if (x.t === 'cellBreak') return '<br>'
      if (x.t === 'br') return '\n'
      if (x.t === 'code') return codeSpan(x.v)
      if (x.t === 'formula') return x.v
      if (x.t === 'link') return sameAddress(x.href, x.c) ? x.href : `[${mdInline(x.c)}](${x.href})`
      return `${MD_MARK[x.t]}${mdInline(x.c)}${MD_MARK[x.t]}`
    })
    .join('')
}

function plainInline(c: Inline[]): string {
  return c
    .map((x) => {
      if (x.t === 'text' || x.t === 'code' || x.t === 'formula' || x.t === 'lineNumber') return x.v
      if (x.t === 'br' || x.t === 'cellBreak') return '\n'
      if (x.t === 'link') return x.bare ? x.href : `${plainInline(x.c)} (${x.href})`
      return plainInline(x.c)
    })
    .join('')
}

function htmlInline(c: Inline[]): string {
  return c
    .map((x) => {
      if (x.t === 'text') return escapeHtml(x.v)
      if (x.t === 'lineNumber') return ''
      if (x.t === 'cellBreak') return escapeHtml('<br>')
      if (x.t === 'formula') return escapeHtml(x.v).replace(/\n/g, '<br>')
      if (x.t === 'br') return '<br>'
      if (x.t === 'code') return `<code>${escapeHtml(x.v)}</code>`
      if (x.t === 'link') return `<a href="${escapeHtml(x.href)}">${htmlInline(x.c)}</a>`
      return `<${HTML_TAG[x.t]}>${htmlInline(x.c)}</${HTML_TAG[x.t]}>`
    })
    .join('')
}

const mdRow = (cells: Inline[][]): string => `| ${cells.map((c) => mdInline(c).replace(/\|/g, '\\|')).join(' | ')} |`

function mdItem(item: ListItem, marker: string): string {
  const task = item.task === undefined ? '' : item.task ? '[x] ' : '[ ] '
  return marker + task + indent(toMarkdown(item.blocks, '\n'), ' '.repeat(marker.length))
}

function mdBlock(b: Block): string {
  switch (b.t) {
    case 'p':
      return mdInline(b.c)
    case 'h':
      return `${'#'.repeat(b.level)} ${mdInline(b.c)}`
    case 'code':
      return `${fence(b.v)}${b.lang}\n${b.v}\n${fence(b.v)}`
    case 'list':
      return b.items.map((it, i) => mdItem(it, b.ordered ? `${b.start + i}. ` : '- ')).join('\n')
    case 'table': {
      const [head = [], ...rows] = b.rows
      return [mdRow(head), `| ${head.map(() => '---').join(' | ')} |`, ...rows.map(mdRow)].join('\n')
    }
    case 'quote':
      return toMarkdown(b.blocks).replace(/^/gm, '> ')
    case 'hr':
      return '---'
  }
}

export function toMarkdown(blocks: Block[], gap = '\n\n'): string {
  return blocks.map(mdBlock).join(gap)
}

function plainItem(item: ListItem, marker: string): string {
  const lead = item.task === undefined ? marker : item.task ? '☑ ' : '☐ '
  return lead + indent(toPlain(item.blocks, '\n'), '  ')
}

const plainRow = (cells: Inline[][]): string => cells.map((c) => plainInline(c).trim().replace(/ *\n */g, ' ')).join('\t')

function plainBlock(b: Block): string {
  switch (b.t) {
    case 'p':
    case 'h':
      return plainInline(b.c)
    case 'code':
      return b.v
    case 'list':
      return b.items.map((it, i) => plainItem(it, b.ordered ? `${b.start + i}. ` : '• ')).join('\n')
    case 'table':
      return b.rows.map(plainRow).join('\n')
    case 'quote':
      return toPlain(b.blocks)
    case 'hr':
      return ''
  }
}

export function toPlain(blocks: Block[], gap = '\n\n'): string {
  return blocks
    .map(plainBlock)
    .filter((s) => s !== '')
    .join(gap)
}

function htmlItem(item: ListItem): string {
  const task = item.task === undefined ? '' : item.task ? '☑ ' : '☐ '
  const [first, ...rest] = item.blocks
  const lead = first?.t === 'p' ? task + htmlInline(first.c) : task + (first ? htmlBlock(first) : '')
  return `<li>${lead}${rest.map(htmlBlock).join('')}</li>`
}

function htmlBlock(b: Block): string {
  switch (b.t) {
    case 'p':
      return `<p>${htmlInline(b.c)}</p>`
    case 'h':
      return `<h${b.level}>${htmlInline(b.c)}</h${b.level}>`
    case 'code':
      return `<pre><code>${escapeHtml(b.v)}</code></pre>`
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul'
      const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : ''
      return `<${tag}${start}>${b.items.map(htmlItem).join('')}</${tag}>`
    }
    case 'table': {
      const [head = [], ...rows] = b.rows
      const tr = (cells: Inline[][], tag: string): string => `<tr>${cells.map((c) => `<${tag}>${htmlInline(c)}</${tag}>`).join('')}</tr>`
      return `<table><thead>${tr(head, 'th')}</thead><tbody>${rows.map((r) => tr(r, 'td')).join('')}</tbody></table>`
    }
    case 'quote':
      return `<blockquote>${toHtml(b.blocks)}</blockquote>`
    case 'hr':
      return '<hr>'
  }
}

export function toHtml(blocks: Block[]): string {
  return blocks.map(htmlBlock).join('')
}
