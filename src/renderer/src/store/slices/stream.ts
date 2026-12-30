// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionStatus, SentMark } from '@shared/protocol'
import { isSessionStart } from '@shared/tool-kind'
import { appendItem, clearApiLive, filterThread, nextId, updateAction, upsertAction } from '../helpers'
import type { State, ThreadItem } from '../types'
import { cardOpened, cardSettled } from '../live-hold'
import type { EventHandlers } from './kit'

type Thinking = Extract<ThreadItem, { role: 'thinking' }>

function rowAt(items: readonly ThreadItem[], role: ThreadItem['role'], id: string | undefined): number {
  return id === undefined ? -1 : items.findLastIndex((it) => it.id === id && it.role === role)
}

function takesNoLine(it: ThreadItem): boolean {
  if (it.role === 'user') return !!it.steer
  if (it.role === 'action') return !!it.card.parentId
  return it.role === 'plan' || ('parentId' in it && !!it.parentId)
}

const withRow = (s: State, sid: string, at: number, row: ThreadItem): Partial<State> => ({
  threads: { ...s.threads, [sid]: (s.threads[sid] ?? []).with(at, row) }
})

const addUnshown = (shown: string, piece: string, offset = shown.length): string =>
  shown.length >= offset + piece.length ? shown : shown.slice(0, offset) + piece

function openRibbon(s: State, sid: string, ribbon: Thinking): Partial<State> {
  const meta = s.runMeta[sid]
  const held = meta?.heldThinking?.itemId === ribbon.id ? meta.heldThinking : undefined
  return {
    threads: { ...s.threads, [sid]: [...(s.threads[sid] ?? []), held ? { ...ribbon, tokens: held.tokens } : ribbon] },
    ...(meta && held ? { runMeta: { ...s.runMeta, [sid]: { ...meta, heldThinking: undefined } } } : {}),
    ...clearApiLive(s, sid)
  }
}

function startedStamp(it: Extract<ThreadItem, { role: 'action' }>, status: ActionStatus): { sent?: SentMark } {
  return status === 'done' && !it.sent && isSessionStart(it.card.tool) ? { sent: { at: Date.now() } } : {}
}

export const streamEvents: EventHandlers<
  | 'assistant.delta'
  | 'assistant.partial'
  | 'assistant.retracted'
  | 'thinking'
  | 'thinking.delta'
  | 'thinking.tokens'
  | 'subagent.text'
  | 'action.started'
  | 'action.updated'
  | 'action.dropped'
  | 'action.progress'
  | 'action.summary'
  | 'output.delta'
> = {
  'assistant.delta': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = rowAt(items, 'assistant', e.itemId)
      const row = items[at]
      const meta = s.runMeta[sid]
      return {
        ...(row?.role === 'assistant'
          ? withRow(s, sid, at, { ...row, text: addUnshown(row.text, e.text, e.offset) })
          : {
              threads: {
                ...s.threads,
                [sid]: [...items, { id: e.itemId ?? nextId(), role: 'assistant', turnId: e.turnId, text: e.text }]
              }
            }),
        runMeta: meta ? { ...s.runMeta, [sid]: { ...meta, outChars: meta.outChars + e.text.length } } : s.runMeta,
        ...clearApiLive(s, sid)
      }
    })
  },

  'assistant.partial': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = rowAt(items, 'assistant', e.itemId)
      const row = { ...items[at], id: e.itemId, role: 'assistant', turnId: e.turnId, text: e.text } as ThreadItem
      return at < 0 ? { threads: { ...s.threads, [sid]: [...items, row] } } : withRow(s, sid, at, row)
    })
  },

  'assistant.retracted': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = items.findLastIndex((it) => it.role === 'assistant' && !it.parentId && it.turnId === e.turnId)
      const row = items[at]
      return row?.role === 'assistant' && row.text !== '' ? withRow(s, sid, at, { ...row, text: '' }) : s
    })
  },

  'thinking.delta': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = rowAt(items, 'thinking', e.itemId)
      const row = items[at]
      if (row?.role !== 'thinking')
        return openRibbon(s, sid, { id: e.itemId ?? nextId(), role: 'thinking', text: e.text, streaming: true })
      return { ...withRow(s, sid, at, { ...row, text: row.text + e.text }), ...clearApiLive(s, sid) }
    })
  },

  'thinking': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = rowAt(items, 'thinking', e.itemId)
      const row = items[at]
      if (!e.text) {
        if (row?.role !== 'thinking') return s
        if (items.slice(at + 1).every(takesNoLine)) return withRow(s, sid, at, { ...row, endedAt: Date.now() })
        return { threads: { ...s.threads, [sid]: items.filter((_, j) => j !== at) } }
      }
      const durationMs = e.durationMs !== undefined ? { durationMs: e.durationMs } : {}
      if (row?.role === 'thinking')
        return withRow(s, sid, at, { ...row, text: e.text, streaming: undefined, ...durationMs })
      const parentId = e.parentId ? { parentId: e.parentId } : {}
      return openRibbon(s, sid, {
        id: e.itemId ?? nextId(),
        role: 'thinking',
        text: e.text,
        ...durationMs,
        ...parentId
      })
    })
  },

  'thinking.tokens': (set, _get, e) => {
    const sid = e.sessionId
    const id = e.itemId
    if (id === undefined) return
    set((s) => {
      const items = s.threads[sid] ?? []
      const at = rowAt(items, 'thinking', id)
      const row = items[at]
      if (row?.role === 'thinking')
        return row.tokens === e.tokens ? s : withRow(s, sid, at, { ...row, tokens: e.tokens })
      const meta = s.runMeta[sid]
      return meta
        ? { runMeta: { ...s.runMeta, [sid]: { ...meta, heldThinking: { itemId: id, tokens: e.tokens } } } }
        : s
    })
  },

  'subagent.text': (set, _get, e) => {
    const sid = e.sessionId
    if (e.failure) {
      const notice = { kind: 'failed', failure: e.failure, message: e.text } as const
      return appendItem(set, sid, { id: nextId(), role: 'notice', notice, parentId: e.parentId })
    }
    set((s) => {
      const items = s.threads[sid] ?? []
      const last = items[items.length - 1]
      if (last && last.role === 'assistant' && last.parentId === e.parentId) {
        const merged = [...items]
        merged[merged.length - 1] = { ...last, text: `${last.text}\n\n${e.text}` }
        return { threads: { ...s.threads, [sid]: merged } }
      }
      return {
        threads: {
          ...s.threads,
          [sid]: [
            ...items,
            { id: nextId(), role: 'assistant', turnId: e.parentId, text: e.text, parentId: e.parentId }
          ]
        }
      }
    })
  },

  'action.started': (set, _get, e) => {
    if (e.action.status === 'running') cardOpened(e.sessionId, e.action.id)
    upsertAction(
      set,
      e.sessionId,
      {
        id: e.action.id,
        role: 'action',
        card: e.action,
        output: ''
      },
      (s) => clearApiLive(s, e.sessionId)
    )
  },

  'action.dropped': (set, _get, e) => {
    set((s) => {
      const items = s.threads[e.sessionId]
      if (!items?.some((it) => it.role === 'action' && it.id === e.actionId)) return s
      return {
        threads: filterThread(s.threads, e.sessionId, (it) => !(it.role === 'action' && it.id === e.actionId))
      }
    })
  },

  'action.updated': (set, _get, e) => {
    const sid = e.sessionId
    if (e.status !== 'running') cardSettled(sid, e.actionId)
    updateAction(set, sid, e.actionId, {
      fn: (it) => {
        const resultLabel = e.resultLabel ?? it.card.resultLabel
        return {
          ...it,
          card: {
            ...it.card,
            status: e.status,
            ...(resultLabel !== undefined ? { resultLabel } : {}),
            ...(e.images ? { images: e.images, ...(e.imageKeys ? { imageKeys: e.imageKeys } : {}) } : {})
          },
          ...startedStamp(it, e.status)
        }
      }
    })
  },

  'action.progress': (set, _get, e) => {
    updateAction(set, e.sessionId, e.actionId, {
      fn: (it) => ({
        ...it,
        progressS: e.elapsedS,
        progressAt: Date.now()
      })
    })
  },

  'action.summary': (set, _get, e) => {
    for (const actionId of e.actionIds)
      updateAction(set, e.sessionId, actionId, { fn: (it) => ({ ...it, summaryText: e.summary }) })
  },

  'output.delta': (set, _get, e) => {
    updateAction(set, e.sessionId, e.actionId, {
      fn: (it) => {
        if (!e.replace) return { ...it, output: it.output + e.chunk }
        return it.output === e.chunk && it.outputClipped === e.clipped ? it : { ...it, output: e.chunk, outputClipped: e.clipped }
      }
    })
  }
}
