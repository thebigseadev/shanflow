// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isBareLink } from './webName'
import { capSweeps, delayFor, isCold, newSpawnState, pace, SETTLE_LINGER_MS, SPAWN_MS, stampTiming, type SpawnState } from './spawn-timing'

export {
  COLD_AFTER_MS,
  newSpawnState,
  SETTLE_LINGER_MS,
  SPAWN_MS,
  SWEEP_CAP,
  SWEEP_LAG_CAP_MS,
  SWEEP_STEP_MS,
  type SpawnLedger,
  type SpawnState
} from './spawn-timing'

export interface HastNode {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  value?: string
  children?: HastNode[]
  position?: { start?: { offset?: number } }
}

const ATOMIC_TAGS = new Set(['pre', 'code', 'hr', 'x-formula'])

const isBareAnchor = (n: HastNode): boolean => {
  const kid = n.children?.length === 1 ? n.children[0]! : undefined
  const href = n.properties?.href
  return n.tagName === 'a' && kid?.type === 'text' && typeof href === 'string' && isBareLink(kid.value ?? '', href)
}

const isAtomic = (n: HastNode): boolean => n.type === 'element' && (ATOMIC_TAGS.has(n.tagName ?? '') || isBareAnchor(n))

function tokSpan(word: string, off: number, state: SpawnState): HastNode {
  const delay = delayFor(state, off)
  const cold = isCold(state, off)
  const properties: Record<string, unknown> = { className: cold ? ['tok', 'cold'] : ['tok'] }
  if (!cold) stampTiming(properties, off, delay, state)
  return { type: 'element', tagName: 'span', properties, children: [{ type: 'text', value: word.replace(/\s+$/, ' ') }] }
}

export const splitWords = (text: string): string[] => text.match(/\S+\s*|\s+/g) ?? []

function tokenize(value: string, start: number, state: SpawnState): HastNode[] {
  const out: HastNode[] = []
  let plain = ''
  let idx = 0
  const flush = (): void => {
    if (!plain) return
    out.push({ type: 'text', value: plain })
    plain = ''
  }
  for (const word of splitWords(value)) {
    const off = start + idx
    if (off < state.floor || !word.trim()) {
      plain += word
    } else {
      flush()
      out.push(tokSpan(word, off, state))
      state.seen.add(off)
    }
    idx += word.length
  }
  flush()
  return out
}

function atomicWrap(el: HastNode, state: SpawnState): void {
  const start = el.position?.start?.offset
  if (start == null || start < state.floor) return
  const props = (el.properties ??= {})
  const cls = props.className
  const classes = Array.isArray(cls) ? [...cls] : cls ? [String(cls)] : []
  if (!classes.includes('tok-atomic')) classes.push('tok-atomic')
  const delay = delayFor(state, start)
  if (isCold(state, start)) {
    if (!classes.includes('cold')) classes.push('cold')
  } else {
    stampTiming(props, start, delay, state)
  }
  props.className = classes
  state.seen.add(start)
}

const isFresh = (state: SpawnState, off: number | undefined): boolean =>
  off != null && off >= state.floor && off > state.maxOff && !state.seen.has(off)

function countNewInText(child: HastNode, state: SpawnState): number {
  const value = child.value ?? ''
  if (!value.trim()) return 0
  const start = child.position?.start?.offset
  if (start == null) return 0
  let n = 0
  let idx = 0
  for (const word of splitWords(value)) {
    if (word.trim() && isFresh(state, start + idx)) n++
    idx += word.length
  }
  return n
}

function countNewIn(child: HastNode, state: SpawnState): number {
  if (child.type === 'text') return countNewInText(child, state)
  if (isAtomic(child)) return isFresh(state, child.position?.start?.offset) ? 1 : 0
  return child.type === 'element' ? countNewWords(child, state) : 0
}

function countNewWords(node: HastNode, state: SpawnState): number {
  let n = 0
  for (const child of node.children ?? []) n += countNewIn(child, state)
  return n
}

export function wrapProseWords(node: HastNode, state: SpawnState = newSpawnState()): void {
  pace(state, countNewWords(node, state))
  walkWrap(node, state)
}

function firstOffsetIn(node: HastNode): number | undefined {
  if (node.type === 'text') {
    const start = node.position?.start?.offset
    const m = start == null ? null : /\S/.exec(node.value ?? '')
    return m ? start! + m.index : undefined
  }
  if (isAtomic(node)) return node.position?.start?.offset
  for (const child of node.children ?? []) {
    const off = firstOffsetIn(child)
    if (off != null) return off
  }
  return undefined
}

function wrapLead(el: HastNode, state: SpawnState, vars: '--li' | '--lead'): void {
  const off = firstOffsetIn(el)
  walkWrap(el, state)
  if (off == null || off < state.floor || isCold(state, off)) return
  const startAt = state.startAt.get(off)
  if (startAt == null) return
  const delay = state.delays.get(off) ?? 0
  const dur = state.durs.get(off) ?? SPAWN_MS
  const props = (el.properties ??= {})
  props['data-sa'] = Math.round(startAt)
  if (dur !== SPAWN_MS) props['data-dur'] = dur
  const parts = [dur !== SPAWN_MS ? `${vars}-dur:${dur}ms` : '', delay > 0 ? `${vars}-delay:${delay}ms` : ''].filter(Boolean)
  if (parts.length) props.style = parts.join(';')
}

const LEAD_VARS: Record<string, '--li' | '--lead'> = { li: '--li', a: '--lead' }

function wrapBlock(el: HastNode, state: SpawnState): void {
  if (el.type !== 'element') return
  const lead = LEAD_VARS[el.tagName ?? '']
  if (isAtomic(el)) atomicWrap(el, state)
  else if (lead) wrapLead(el, state, lead)
  else walkWrap(el, state)
}

function wrapText(children: HastNode[], i: number, state: SpawnState): number {
  const value = children[i]!.value ?? ''
  const start = children[i]!.position?.start?.offset
  if (!value.trim() || start == null || start + value.length <= state.floor) return i
  const repl = tokenize(value, start, state)
  children.splice(i, 1, ...repl)
  return i + repl.length - 1
}

function walkWrap(node: HastNode, state: SpawnState): void {
  const children = node.children ?? []
  for (let i = 0; i < children.length; i++) {
    if (children[i]!.type === 'text') i = wrapText(children, i, state)
    else wrapBlock(children[i]!, state)
  }
}

export function wrapHotBlocks(tree: HastNode, state: SpawnState = newSpawnState(), now = 0): void {
  state.now = now
  const hot: HastNode[] = []
  let fresh = 0
  for (const child of tree.children ?? []) {
    if (child.type !== 'element') continue
    const start = child.position?.start?.offset
    const n = countNewIn(child, state)
    fresh += n
    if (n > 0) {
      if (start != null) state.hotUntil.set(start, now + SETTLE_LINGER_MS)
      hot.push(child)
    } else if (start != null && now < (state.hotUntil.get(start) ?? 0)) {
      hot.push(child)
    }
  }
  capSweeps(state, fresh)
  pace(state, fresh)
  for (const b of hot) wrapBlock(b, state)
}

export function syncSpawnMount(el: HTMLElement | null): void {
  if (!el || el.dataset.sa === undefined) return
  const startAt = Number(el.dataset.sa)
  if (!Number.isFinite(startAt)) return
  const dur = Number(el.dataset.dur || SPAWN_MS)
  const rem = Math.round(startAt - performance.now())
  if (rem <= -dur) {
    el.classList.add('cold')
    el.style.animationDelay = ''
    return
  }
  if (el.tagName === 'LI') el.style.setProperty('--li-delay', `${rem}ms`)
  else if (el.tagName === 'A' && !el.classList.contains('tok-atomic')) el.style.setProperty('--lead-delay', `${rem}ms`)
  else el.style.animationDelay = rem === 0 ? '' : `${rem}ms`
}

export function rehypeStreamSpawn(options?: { state?: SpawnState }) {
  const state = options?.state ?? newSpawnState()
  return (tree: HastNode): void => wrapHotBlocks(tree, state, performance.now())
}
