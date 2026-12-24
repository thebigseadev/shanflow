// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Row } from './rows'

export type Tops = Float64Array & { ends?: Float64Array }

export function arithmeticTops(rows: Row[], lineH: number, foldH: number, extra?: Map<number, number>): Tops {
  const top = new Float64Array(rows.length + 1)
  const ends = new Float64Array(rows.length)
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!
    ends[i] = top[i]! + (r.k === 'line' ? lineH : r.k === 'fold' ? foldH : 0)
    top[i + 1] = ends[i]! + (extra?.get(i) ?? 0)
  }
  return Object.assign(top, { ends })
}

export function measuredTops(container: HTMLElement, count: number): Tops {
  const top = new Float64Array(count + 1)
  const ends = new Float64Array(count)
  const kids = container.querySelectorAll(':scope > .r')
  for (let i = 0; i < count; i++) {
    const el = kids[i] as HTMLElement | undefined
    top[i] = el ? el.offsetTop : top[i - 1] ?? 0
    ends[i] = el ? el.offsetTop + el.offsetHeight : top[i]!
  }
  top[count] = count ? ends[count - 1]! : 0
  return Object.assign(top, { ends })
}

export function rowAt(top: Tops, y: number): number {
  let lo = 0
  let hi = top.length - 2
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (top[mid + 1]! <= y) lo = mid + 1
    else hi = mid
  }
  return Math.max(0, lo)
}

export function visibleRange(top: Tops, scrollTop: number, height: number, overscan = 24): [number, number] {
  const n = top.length - 1
  if (n <= 0) return [0, 0]
  const lo = Math.max(0, rowAt(top, scrollTop) - overscan)
  const hi = Math.min(n, rowAt(top, scrollTop + height) + 1 + overscan)
  return [lo, hi]
}

export interface Place {
  newLine: number
  underTop: number
}

const numbered = (r: Row): number => (r.k === 'line' ? (r.n ?? -r.o!) : 0)

export function placeAt(rows: Row[], top: Tops, y: number): Place | null {
  let i = rows.findIndex((r, k) => top[k]! >= y && numbered(r) > 0)
  if (i < 0) i = rows.findLastIndex((r) => numbered(r) > 0)
  if (i < 0) i = rows.findIndex((r, k) => top[k]! >= y && numbered(r) < 0)
  return i < 0 ? null : { newLine: numbered(rows[i]!), underTop: top[i]! - y }
}

export function placeY(rows: Row[], top: Tops, place: Place): number | null {
  const i = rows.findIndex((r) => numbered(r) === place.newLine)
  return i < 0 ? null : top[i]! - place.underTop
}

export type Span = [number, number]

export const spanY = (top: Tops, s: Span): [number, number] => [top[s[0]]!, top.ends?.[s[1]] ?? top[s[1] + 1]!]

export function anchors(tl: Tops, tr: Tops, sl: Span[], sr: Span[]): [number, number][] {
  const a: [number, number][] = [[0, 0]]
  for (let i = 0; i < sl.length; i++) {
    const l = sl[i]
    const r = sr[i]
    if (!l || !r) continue
    const [l0, l1] = spanY(tl, l)
    const [r0, r1] = spanY(tr, r)
    a.push([l0, r0], [l1, r1])
  }
  a.push([tl[tl.length - 1]!, tr[tr.length - 1]!])
  return a
}

export function mapY(a: [number, number][], y: number, from: 0 | 1): number {
  const to = from === 0 ? 1 : 0
  for (let k = 1; k < a.length; k++) {
    const p = a[k - 1]!
    const q = a[k]!
    if (y <= q[from] || k === a.length - 1) {
      const span = q[from] - p[from]
      return span > 0 ? p[to] + ((y - p[from]) / span) * (q[to] - p[to]) : q[to]
    }
  }
  return y
}

export function bandPath(w: number, [y0, y1]: [number, number], [z0, z1]: [number, number]): { fill: string; edge: string } {
  const c = w / 2
  return {
    fill: `M0 ${y0}C${c} ${y0} ${c} ${z0} ${w} ${z0}L${w} ${z1}C${c} ${z1} ${c} ${y1} 0 ${y1}Z`,
    edge: `M0 ${y0}C${c} ${y0} ${c} ${z0} ${w} ${z0}M0 ${y1}C${c} ${y1} ${c} ${z1} ${w} ${z1}`
  }
}
