// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DiffLine } from './protocol'

const MAX_DIFF = 400
const CONTEXT = 3

const at = (lines: string[], i: number): string => lines[i] ?? ''

export interface LineDiff {
  hunks: DiffLine[]
  additions: number
  deletions: number
  truncated: boolean
}

export const withoutLastBreak = (text: string): string => text.replace(/\n$/, '')

export function lineDiff(oldStr: string, newStr: string): LineDiff {
  const oldL = oldStr === '' ? [] : oldStr.split('\n')
  const newL = newStr === '' ? [] : newStr.split('\n')
  let pre = 0
  while (pre < oldL.length && pre < newL.length && oldL[pre] === newL[pre]) pre++
  let suf = 0
  while (
    suf < oldL.length - pre &&
    suf < newL.length - pre &&
    oldL[oldL.length - 1 - suf] === newL[newL.length - 1 - suf]
  )
    suf++

  const additions = Math.max(0, newL.length - suf - pre)
  const deletions = Math.max(0, oldL.length - suf - pre)
  return {
    hunks: cappedHunks(oldL, newL, pre, suf),
    additions,
    deletions,
    truncated: pre + deletions + additions + suf > MAX_DIFF
  }
}

function cappedHunks(oldL: string[], newL: string[], pre: number, suf: number): DiffLine[] {
  const additions = newL.length - suf - pre
  const deletions = oldL.length - suf - pre
  const context = pre + deletions + additions + suf > MAX_DIFF ? CONTEXT : MAX_DIFF
  const lead = Math.min(pre, context)
  const tail = Math.min(suf, context)
  const room = MAX_DIFF - lead - tail
  const adds = Math.min(additions, Math.max(room - deletions, Math.floor(room / 2)))
  const dels = Math.min(deletions, room - adds)

  const hunks: DiffLine[] = []
  const ctx = (l: string, n: number): number => hunks.push({ type: 'ctx', oldNo: n, newNo: n, text: l })
  for (let i = pre - lead; i < pre; i++) ctx(at(oldL, i), i + 1)
  for (let i = pre; i < pre + dels; i++) hunks.push({ type: 'del', oldNo: i + 1, text: at(oldL, i) })
  for (let i = pre; i < pre + adds; i++) hunks.push({ type: 'add', newNo: i + 1, text: at(newL, i) })
  for (let i = newL.length - suf; i < newL.length - suf + tail; i++) ctx(at(newL, i), i + 1)
  return hunks
}

export function opSides(hunks: readonly DiffLine[]): { before: string; after: string } {
  const before: string[] = []
  const after: string[] = []
  for (const h of hunks) {
    if (h.type === 'ctx' || h.type === 'del') before.push(h.text)
    if (h.type === 'ctx' || h.type === 'add') after.push(h.text)
  }
  return { before: before.join('\n'), after: after.join('\n') }
}
