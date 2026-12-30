// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendItem, nextId } from '../helpers'
import type { EventHandlers, EventOf, StoreSet } from './kit'
import { trace } from '../../components/lib/trace'
import { endRunPatch } from '../run-end'
import { patchPhase } from '../run-phase'

const evlog = trace('event')

export const compactionEvents: EventHandlers<
  'compaction.run' | 'compaction.started' | 'compaction.ended' | 'compaction.resized'
> = {
  'compaction.run': (set, _get, e) => {
    const sid = e.sessionId
    evlog('compaction.run', { sid })
    set((s) => {
      const meta = s.runMeta[sid] ?? { startedAt: Date.now(), outChars: 0, tokens: 0 }
      return { runMeta: { ...s.runMeta, [sid]: { ...meta, idleCompact: true } }, ...patchPhase(s, sid, { turnDone: undefined }) }
    })
  },
  'compaction.started': (set, _get, e) => {
    const sid = e.sessionId
    evlog('compaction.started', { sid, initiator: e.initiator })
    set((s) => patchPhase(s, sid, { compacting: true, recompacted: true }))
  },

  'compaction.ended': (set, _get, e) => {
    const sid = e.sessionId
    evlog('compaction.ended', { sid, result: e.result })
    set((s) => patchPhase(s, sid, { compacting: undefined }))
    if (e.result === 'failed') return onCompactFailed(set, sid, e.error)
    if (e.result === 'skipped') return onCompactSkipped(set, sid)
    onCompactSuccess(set, sid, e)
  },

  'compaction.resized': (set, _get, e) => {
    const { sessionId: sid, preTokens: pre, postTokens: post } = e
    set((s) => {
      const last = s.lastCompaction[sid]
      const items = s.threads[sid] ?? []
      const i = items.findLastIndex((it) => it.role === 'assistant' && it.compact?.preTokens === pre)
      const it = items[i]
      return {
        ...(last?.preTokens === pre
          ? { lastCompaction: { ...s.lastCompaction, [sid]: { ...last, postTokens: post } } }
          : {}),
        ...(it?.role === 'assistant' && it.compact
          ? { threads: { ...s.threads, [sid]: items.with(i, { ...it, compact: { ...it.compact, postTokens: post } }) } }
          : {})
      }
    })
  }
}

function onCompactFailed(set: StoreSet, sid: string, error: string | undefined): void {
  evlog.warn('compaction.failed', { sid, error })
  set((s) => patchPhase(s, sid, { awaitingCompact: undefined, recompacted: undefined }))
  appendItem(set, sid, { id: nextId(), role: 'notice', notice: { kind: 'compact-failed', error } })
}

function onCompactSkipped(set: StoreSet, sid: string): void {
  evlog('compaction.skipped', { sid })
  set((s) => endRunPatch(s, sid, 'rejected'))
  appendItem(set, sid, { id: nextId(), role: 'notice', notice: { kind: 'compact-skipped' } })
}

function onCompactSuccess(set: StoreSet, sid: string, e: EventOf<'compaction.ended'>): void {
  const compact = { initiator: e.initiator, preTokens: e.preTokens, postTokens: e.postTokens, checkpointUuid: e.checkpointUuid }
  set((s) => ({ lastCompaction: { ...s.lastCompaction, [sid]: { ...compact, at: Date.now() } } }))
  appendItem(set, sid, {
    id: nextId(),
    role: 'assistant',
    turnId: `compact-${nextId()}`,
    text: e.summary ?? '',
    compact
  })
}
