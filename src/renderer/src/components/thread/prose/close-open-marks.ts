// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { endsInOpenFormula, inLineEnd, isOpenInLine } from './formula-source'

type Mark = { mark: '`' | '**' | '~~' | '[' | '('; at: number }

const TICK_FENCE = /^\s*`{3,}/gm
const TILDE_FENCE = /^\s*~{3,}/gm
const CLOSER: Record<Mark['mark'], string> = { '`': '`', '**': '**', '~~': '~~', '[': '', '(': '#)' }

const inFence = (src: string): boolean =>
  (src.match(TICK_FENCE)?.length ?? 0) % 2 === 1 || (src.match(TILDE_FENCE)?.length ?? 0) % 2 === 1

const opensAt = (line: string, i: number, width: number): boolean =>
  i + width >= line.length || /\S/.test(line[i + width]!)

const emphasisAt = (line: string, i: number): boolean => !/[\w/*]/.test(line[i - 1] ?? '') && opensAt(line, i, 2)

function pair(open: Mark[], mark: Mark['mark'], at: number, opens: boolean): void {
  const top = open.findLastIndex((o) => o.mark === mark)
  if (top >= 0) open.splice(top, 1)
  else if (opens) open.push({ mark, at })
}

function linkEnd(line: string, open: Mark[], i: number): number {
  const top = open.findLastIndex((o) => o.mark === '[')
  if (top < 0) return i + 1
  open.splice(top, 1)
  if (line[i + 1] !== '(') return i + 1
  const close = line.indexOf(')', i + 2)
  if (close >= 0) return close + 1
  open.push({ mark: '(', at: i + 1 })
  return line.length
}

function scanMark(line: string, open: Mark[], i: number): number {
  const ch = line[i]
  if (ch === '$' || ch === '\\') {
    const end = isOpenInLine(line, i) ? line.length : inLineEnd(line, i)
    if (end !== undefined) return end
    if (ch === '\\') return i + 2
  }
  if (ch === '`') {
    const end = line.indexOf('`', i + 1)
    if (end >= 0) return end + 1
    open.push({ mark: '`', at: i })
    return line.length
  }
  const two = line.slice(i, i + 2)
  if (two === '**' || two === '~~') {
    pair(open, two, i, emphasisAt(line, i))
    return i + 2
  }
  if (ch === '[' && !/[\w!]/.test(line[i - 1] ?? '') && opensAt(line, i, 1)) open.push({ mark: '[', at: i })
  if (ch === ']') return linkEnd(line, open, i)
  return i + 1
}

function openMarks(line: string): Mark[] {
  const open: Mark[] = []
  for (let i = 0; i < line.length; ) i = scanMark(line, open, i)
  return open
}

export function closeOpenMarks(src: string): string {
  const body = src.trimEnd()
  const tail = src.slice(body.length)
  if (tail.includes('\n') || inFence(body) || endsInOpenFormula(body)) return src
  const lineStart = body.lastIndexOf('\n') + 1
  let out = body
  for (const o of openMarks(body.slice(lineStart)).reverse()) {
    const at = lineStart + o.at
    if (o.mark === '[') continue
    if (o.mark === '(') out = out.slice(0, at + 1) + CLOSER['(']
    else if (out.length - at <= o.mark.length) out = out.slice(0, at).trimEnd()
    else out += CLOSER[o.mark]
  }
  return out + tail
}

const OPEN_ADDRESS = /(^|[\s(<*_~])(?:https?:\/\/|www\.)\S*$/i

export function holdOpenAddress(src: string): string {
  const m = OPEN_ADDRESS.exec(src)
  if (!m || inFence(src)) return src
  const at = m.index + m[1]!.length
  const line = src.slice(src.lastIndexOf('\n', at) + 1, at)
  if (line.endsWith('](') || (line.match(/`/g)?.length ?? 0) % 2 === 1) return src
  return src.slice(0, at)
}

const OPEN_ITEM = /\n[ \t>]*(?:[-*+]|\d+[.)])[ \t]*(?:\[(?:[ xX]\]?)?[ \t]*)?$/

export function holdOpenItem(src: string): string {
  return inFence(src) ? src : src.replace(OPEN_ITEM, '\n')
}
