// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State, ThreadItem } from '../types'
import type { StoreGet, StoreSet } from './kit'
import { prefersReducedMotion } from '../helpers'
import { joinDocs } from '../composer-doc'
import { returnToComposer } from '../composer-return'

type UserItem = Extract<ThreadItem, { role: 'user' }>

export const UNSEND_EXIT_MS = 180

export interface Unsending {
  ids: string[]
  phase: 'withdrawing' | 'leaving'
}

export interface StopBeatState {
  unsending: Record<string, Unsending>
  freshStop: Record<string, true>
}

export function unsendableTurn(items: readonly ThreadItem[]): UserItem[] | undefined {
  const turn: UserItem[] = []
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.role !== 'user') return undefined
    if (it.steer) continue
    if (it.from || !it.doc) return undefined
    turn.unshift(it)
    if (!it.steeredIn) return turn
  }
  return undefined
}

export function unsendPhase(s: State, itemId: string): Unsending['phase'] | undefined {
  const sid = s.activeId
  const u = sid ? s.unsending[sid] : undefined
  if (!sid || !u?.ids.includes(itemId)) return undefined
  if (u.phase === 'withdrawing' && s.threads[sid]?.at(-1)?.role !== 'user') return undefined
  return u.phase
}

const VERDICT_TIMEOUT_MS = 10_000

export function beginUnsend(set: StoreSet, get: StoreGet, sid: string, turn: readonly UserItem[]): void {
  const mine: Unsending = { ids: turn.map((it) => it.id), phase: 'withdrawing' }
  set((s) => ({ unsending: { ...s.unsending, [sid]: mine } }))
  setTimeout(() => {
    if (get().unsending[sid] === mine) resolveUnsend(set, get, sid, false)
  }, VERDICT_TIMEOUT_MS)
}

export function resolveUnsend(set: StoreSet, get: StoreGet, sid: string, unsent: boolean): void {
  const ids = get().unsending[sid]?.ids ?? (unsent ? unsendableTurn(get().threads[sid] ?? [])?.map((it) => it.id) : undefined)
  if (!ids) return
  if (!unsent) {
    set((s) => ({ unsending: without(s.unsending, sid) }))
    if (sid === get().activeId) void get().reloadHistory(sid)
    return
  }
  const turn = (get().threads[sid] ?? []).filter((it): it is UserItem => it.role === 'user' && ids.includes(it.id))
  restore(set, get, sid, turn)
  const mine: Unsending = { ids, phase: 'leaving' }
  set((s) => ({ unsending: { ...s.unsending, [sid]: mine } }))
  setTimeout(() => finishUnsend(set, get, sid, mine), prefersReducedMotion() ? 0 : UNSEND_EXIT_MS)
}

function finishUnsend(set: StoreSet, get: StoreGet, sid: string, mine: Unsending): void {
  if (get().unsending[sid] !== mine) return
  set((s) => ({
    unsending: without(s.unsending, sid),
    freshStop: without(s.freshStop, sid),
    threads: { ...s.threads, [sid]: (s.threads[sid] ?? []).filter((it) => !mine.ids.includes(it.id)) }
  }))
  if (sid === get().activeId) void get().reloadHistory(sid)
}

function restore(set: StoreSet, get: StoreGet, sid: string, turn: readonly UserItem[]): void {
  const docs = turn.flatMap((it) => (it.doc ? [it.doc] : []))
  returnToComposer(get, sid, { text: '', doc: joinDocs(docs) }, false)
  const recalled = turn.map((it) => ({ text: it.text, at: it.at ?? Date.now() }))
  set((s) => ({ unsentPrompts: { ...s.unsentPrompts, [sid]: [...(s.unsentPrompts[sid] ?? []), ...recalled] } }))
}

function without<T>(rec: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _, ...rest } = rec
  return rest
}
