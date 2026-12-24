// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { unnamedFiles } from '@shared/attachments'
import { sentNotes } from '@shared/page-notes'
import type { QueuedPrompt, State, ThreadItem } from './types'
import { trace } from '../components/lib/trace'
import { mapThread } from './thread-ops'
import { requestRise } from './slices/thread-snap'

export { prefersReducedMotion } from '../components/lib/reducedMotion'

const log = trace('store')

const moveToEnd = (items: ThreadItem[], idx: number, row: ThreadItem): ThreadItem[] => [
  ...items.slice(0, idx),
  ...items.slice(idx + 1),
  row
]

const replaceAt = (items: ThreadItem[], idx: number, row: ThreadItem): ThreadItem[] =>
  items.map((it, i) => (i === idx ? row : it))

type UserItem = Extract<ThreadItem, { role: 'user' }>
type BubblePrompt = Pick<QueuedPrompt, 'text' | 'images' | 'files' | 'doc' | 'pageNotes' | 'terminalOutput'>

export function userBubble(id: string, prompt: BubblePrompt, inFlight: boolean): UserItem {
  const { text, files, doc, terminalOutput } = prompt
  const images = [...(prompt.images ?? []), ...(prompt.pageNotes?.images ?? [])]
  const named = unnamedFiles(text, files?.map((f) => f.name) ?? [])
  const notes = prompt.pageNotes ? sentNotes(prompt.pageNotes) : []
  return {
    id,
    role: 'user',
    text,
    images: images.length ? images.map((im) => `data:${im.mediaType};base64,${im.data}`) : undefined,
    attachedFiles: named.length ? named : undefined,
    at: Date.now(),
    ...(doc ? { doc } : {}),
    ...(terminalOutput?.length ? { terminalOutput } : {}),
    ...(notes.length ? { pageNotes: notes } : {}),
    ...(inFlight ? { steer: 'steering' as const } : {})
  }
}

export function trackSteer(s: State, sid: string, cid: string, payload: QueuedPrompt): Partial<State> {
  return { steerPayloads: { ...s.steerPayloads, [sid]: { ...(s.steerPayloads[sid] ?? {}), [cid]: payload } } }
}

export function settleSteers(s: State, sid: string): Partial<State> {
  const inFlight = Object.keys(s.steerPayloads[sid] ?? {}).length
  const items = s.threads[sid] ?? []
  const hasLive = items.some((it) => it.role === 'user' && it.steer)
  if (!inFlight && !hasLive) return {}
  log('settleSteers', { sid, stack: inFlight, hadLive: hasLive })
  const { [sid]: _dropPay, ...steerPayloads } = s.steerPayloads
  const nextThreads = hasLive
    ? {
        ...s.threads,
        [sid]: items.map((it) =>
          it.role === 'user' && it.steer ? { ...it, steer: undefined, steeredIn: true } : it
        )
      }
    : s.threads
  return { steerPayloads, threads: nextThreads }
}

function settleRow(items: ThreadItem[], idx: number, live: UserItem): ThreadItem[] {
  const settled = { ...live, steer: undefined, steeredIn: true }
  return live.steer === 'folding' ? replaceAt(items, idx, settled) : moveToEnd(items, idx, settled)
}

export function settleSteerRow(s: State, sid: string, clientMsgId: string): Partial<State> {
  const items = s.threads[sid] ?? []
  const idx = items.findIndex(
    (it) => it.role === 'user' && it.id === clientMsgId && (it.steer === 'steering' || it.steer === 'folding')
  )
  const row = items[idx]
  const live = row && row.role === 'user' ? row : undefined
  const hasPayload = clientMsgId in (s.steerPayloads[sid] ?? {})
  if (!live && !hasPayload) return {}
  log('settleSteerRow', { sid, clientMsgId, moved: !!live })
  const { [clientMsgId]: _pay, ...payloads } = s.steerPayloads[sid] ?? {}
  return {
    threads: live ? { ...s.threads, [sid]: settleRow(items, idx, live) } : s.threads,
    steerPayloads: { ...s.steerPayloads, [sid]: payloads },
    ...(live ? requestRise(s, sid, clientMsgId) : {})
  }
}

export function returnSteer(s: State, sid: string, clientMsgId: string): Partial<State> {
  const items = s.threads[sid] ?? []
  log('returnSteer', { sid, clientMsgId })
  const inbound = items.some((it) => it.role === 'user' && it.from && it.id === clientMsgId)
  const { [clientMsgId]: steered, ...kept } = s.steerPayloads[sid] ?? {}
  const released = s.releasedPrompt[sid]
  const payload = steered ?? (released?.id === clientMsgId ? released.prompt : undefined)
  const moved = payload && !inbound ? { [clientMsgId]: payload } : {}
  return {
    threads: { ...s.threads, [sid]: items.filter((it) => !(it.role === 'user' && !it.steeredIn && it.id === clientMsgId)) },
    steerPayloads: { ...s.steerPayloads, [sid]: kept },
    queuedPayloads: { ...s.queuedPayloads, [sid]: { ...(s.queuedPayloads[sid] ?? {}), ...moved } }
  }
}

export function dropSteerRow(s: State, sid: string, clientMsgId: string): Partial<State> {
  log('dropSteerRow', { sid, clientMsgId })
  const { [clientMsgId]: _pay, ...payloads } = s.steerPayloads[sid] ?? {}
  return {
    threads: {
      ...s.threads,
      [sid]: (s.threads[sid] ?? []).filter((it) => !(it.role === 'user' && it.id === clientMsgId))
    },
    steerPayloads: { ...s.steerPayloads, [sid]: payloads }
  }
}

export function keyFoldedSteer(s: State, sid: string, clientMsgId: string, promptId: string): Partial<State> {
  return {
    threads: mapThread(s.threads, sid, (it) => (it.role === 'user' && it.id === clientMsgId ? { ...it, promptId } : it))
  }
}

export function beginSteerFold(s: State, sid: string, clientMsgId: string): Partial<State> {
  const items = s.threads[sid] ?? []
  const idx = items.findIndex((it) => it.role === 'user' && it.id === clientMsgId && it.steer === 'steering')
  const row = items[idx]
  if (!row || row.role !== 'user') return settleSteerRow(s, sid, clientMsgId)
  log('beginSteerFold', { sid, clientMsgId })
  const { [clientMsgId]: _pay, ...payloads } = s.steerPayloads[sid] ?? {}
  const folding = { ...row, steer: 'folding' as const }
  return {
    threads: { ...s.threads, [sid]: moveToEnd(items, idx, folding) },
    steerPayloads: { ...s.steerPayloads, [sid]: payloads }
  }
}
