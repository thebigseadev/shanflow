// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendItem, filterThread, nextId } from '../helpers'
import { mapThread } from '../thread-ops'
import type { EventHandlers, StoreGet, StoreSet } from './kit'
import type { ThreadItem } from '../thread-types'
import { dropScheduleGate } from './schedules'
import { pendingPermission, pendingQuestion, settledPermission, settledQuestion, settledElsewhere } from './turn-gate-answers'
import { trace } from '../../components/lib/trace'
import { isClaudeEdit } from '../../components/thread/gates/approval-copy'
import { mergeOverrides } from '@shared/options'
import { permissionRowId } from '@shared/protocol'

const evlog = trace('event')

export const gateEvents: EventHandlers<
  | 'permission.request'
  | 'permission.autodenied'
  | 'plan.decided'
  | 'question.asked'
  | 'elicitation.asked'
  | 'gate.cancelled'
  | 'gate.answered'
> = {
  'permission.request': (set, _get, e) => {
    const sid = e.sessionId
    evlog('permission.request', { sid, requestId: e.request.id })
    appendItem(set, sid, {
      id: permissionRowId(e.request),
      role: 'permission',
      request: e.request,
      status: 'pending'
    })
  },

  'permission.autodenied': (set, _get, e) => {
    const sid = e.sessionId
    evlog('permission.autodenied', { sid, toolUseId: e.denial.toolUseId })
    appendItem(set, sid, {
      id: e.denial.toolUseId,
      role: 'denial',
      denial: e.denial
    })
  },

  'plan.decided': (set, _get, e) => {
    const sid = e.sessionId
    evlog('plan.decided', { sid, resolution: e.record.resolution, mode: e.record.mode })
    set((s) => ({
      threads: filterThread(s.threads, sid, (it) => !(it.role === 'permission' && it.request.kind === 'plan' && it.status !== 'pending'))
    }))
    appendItem(set, sid, { id: nextId(), role: 'planRecord', record: e.record })
  },

  'question.asked': (set, _get, e) => {
    const sid = e.sessionId
    evlog('question.asked', { sid, requestId: e.requestId, questions: e.questions.length })
    appendItem(set, sid, {
      id: nextId(),
      role: 'question',
      requestId: e.requestId,
      toolUseId: e.toolUseId,
      questions: e.questions,
      status: 'pending',
      ...(e.async ? { async: true } : {})
    })
  },

  'elicitation.asked': (set, _get, e) => {
    const sid = e.sessionId
    evlog('elicitation.asked', { sid, requestId: e.elicitation.requestId, server: e.elicitation.server })
    appendItem(set, sid, { id: nextId(), role: 'elicitation', elicitation: e.elicitation, status: 'pending' })
  },

  'gate.cancelled': (set, _get, e) => {
    const sid = e.sessionId
    evlog('gate.cancelled', { sid, requestId: e.requestId, reason: e.reason })
    set((s) => {
      const items = s.threads[sid]
      if (!items) return s
      if (e.reason === 'expired') {
        const kept = items.filter((it) => it.role === 'scheduleGate' || !cancellable(it, e.requestId))
        return kept.length === items.length ? s : { threads: { ...s.threads, [sid]: kept } }
      }
      let hit = false
      const next = items.map((it) => {
        if (it.role === 'scheduleGate' || !cancellable(it, e.requestId)) return it
        hit = true
        if (it.role === 'elicitation') {
          return { ...it, status: 'cancelled' as const, cancelReason: e.reason, settledAt: Date.now() }
        }
        if (it.role === 'question' && e.reason === 'replied') return { ...it, status: 'answered' as const }
        if (it.role === 'permission' || it.role === 'question') {
          return { ...it, status: 'cancelled' as const, cancelReason: e.reason }
        }
        return { ...it, status: 'cancelled' as const }
      })
      return hit ? { threads: { ...s.threads, [sid]: next } } : s
    })
    dropScheduleGate(set, sid, e.requestId)
  },

  'gate.answered': (set, get, e) => {
    const sid = e.sessionId
    const { answer } = e
    evlog('gate.answered', { sid, requestId: e.requestId, kind: answer.kind })
    if (answer.kind === 'permission' && answer.decision === 'allow-session') showAcceptEdits(set, get, sid, e.requestId)
    const permission = pendingPermission(e.requestId)
    const question = pendingQuestion(e.requestId)
    if (answer.kind === 'plan') return set((s) => ({ threads: filterThread(s.threads, sid, (it) => !permission(it)) }))
    set((s) => ({
      threads: mapThread(s.threads, sid, (it): ThreadItem => {
        if (permission(it) && answer.kind === 'permission') return settledPermission(it, answer.decision)
        if (question(it) && answer.kind === 'question') return settledQuestion(it, answer.answers)
        return answer.kind === 'permission' ? settledElsewhere(it, e.requestId, answer.decision) : it
      })
    }))
  }
}

export function cancellable(it: ThreadItem, requestId: string): boolean {
  switch (it.role) {
    case 'permission':
      return it.request.id === requestId && it.status !== 'cancelled'
    case 'question':
      return it.requestId === requestId && it.status !== 'cancelled'
    case 'elicitation':
      return it.elicitation.requestId === requestId && it.status === 'pending'
    case 'disambiguate':
    case 'confirm':
    case 'startGate':
      return it.requestId === requestId && it.status === 'pending'
    default:
      return false
  }
}

function showAcceptEdits(set: StoreSet, get: StoreGet, sid: string, requestId: string): void {
  const card = get().threads[sid]?.find((it) => it.role === 'permission' && it.request.id === requestId)
  if (card?.role !== 'permission' || !isClaudeEdit(card.request)) return
  set((s) => ({
    sessions: s.sessions.map((x) => (x.id === sid ? { ...x, options: mergeOverrides(x.options, { permissionMode: 'acceptEdits' }) } : x))
  }))
}
