// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, SettledCard, TimelineGloss } from '@shared/protocol'
import type { ThreadItem } from '../store/thread-types'
import { forgetAbove } from './new-conversation'

export type HistoryIdSource = (item: HistoryItem, index: number) => string

const userItem = (h: Extract<HistoryItem, { kind: 'user' }>, id: string): ThreadItem => ({
  id,
  role: 'user',
  ...(h.id ? { promptId: h.id } : {}),
  text: h.text,
  from: h.from,
  title: h.title,
  needsResponse: h.needsResponse,
  ...(h.delivery ? { delivery: h.delivery } : {}),
  images: h.images,
  attachedFiles: h.attachedFiles,
  ...(h.pastedSizes ? { pastedSizes: h.pastedSizes } : {}),
  ...(h.pastedPaths ? { pastedPaths: h.pastedPaths } : {}),
  ...(h.terminalOutput ? { terminalOutput: h.terminalOutput } : {}),
  ...(h.pageNotes ? { pageNotes: h.pageNotes } : {}),
  at: h.at,
  checkpointUuid: h.checkpointUuid,
  ...(h.nest ? { nest: h.nest } : {}),
  ...(h.board ? { board: h.board } : {}),
  ...(h.answer ? { answer: h.answer } : {}),
  ...(h.commandsUnasked ? { commandsUnasked: h.commandsUnasked } : {}),
  ...(h.folderNotAdded ? { folderNotAdded: true } : {})
})

function questionItem(h: Extract<HistoryItem, { kind: 'question' }>): ThreadItem {
  const card = { id: h.id, role: 'question', requestId: h.id, toolUseId: h.id, questions: h.questions } as const
  if (h.answers !== undefined) return { ...card, status: 'answered', answers: h.answers, at: h.at }
  return { ...card, status: h.replied ? 'answered' : 'pending', async: true }
}

const settledCardItem = (h: SettledCard, id: string): ThreadItem =>
  h.kind === 'auto-denied'
    ? { id, role: 'denial', denial: h.denial }
    : { id, role: 'permission', request: h.request, status: h.kind, ...(h.reason ? { cancelReason: h.reason } : {}) }

interface PromptAnchor {
  checkpointUuid: string
  gloss?: TimelineGloss | undefined
}

const anchorOf = (anchor: PromptAnchor | null): Partial<PromptAnchor> => ({
  ...(anchor ? { checkpointUuid: anchor.checkpointUuid } : {}),
  ...(anchor?.gloss ? { gloss: anchor.gloss } : {})
})

const assistantItem = (h: Extract<HistoryItem, { kind: 'assistant' }>, id: string, anchor: PromptAnchor | null): ThreadItem => ({
  id,
  role: 'assistant',
  turnId: 'history',
  text: h.text,
  ...(h.compact ? { compact: h.compact } : {}),
  ...anchorOf(anchor)
})

export function historyToThreadItems(history: HistoryItem[], idOf: HistoryIdSource): ThreadItem[] {
  let pending: PromptAnchor | null = null
  const items = history.map((h, i): ThreadItem => {
    const id = h.id ?? idOf(h, i)
    switch (h.kind) {
      case 'user':
        pending = h.checkpointUuid ? { checkpointUuid: h.checkpointUuid, gloss: h.gloss } : null
        return userItem(h, id)
      case 'assistant': {
        const item = assistantItem(h, id, pending)
        pending = null
        return item
      }
      case 'notice': {
        const item: ThreadItem = { id, role: 'notice', notice: h.notice, ...anchorOf(pending) }
        pending = null
        return item
      }
      case 'wake':
        return { id, role: 'wake', tasks: h.tasks, at: h.at }
      case 'action':
        return { id: h.card.id, role: 'action', card: h.card, output: h.output, diff: h.diff, sent: h.sent }
      case 'plan':
        return { id, role: 'plan', steps: h.steps }
      case 'plan-decision':
        return { id, role: 'planRecord', record: h.record }
      case 'nest-record':
        return { id, role: 'nestRecord', record: h.record }
      case 'carried':
        return { id, role: 'carried', from: h.from, entries: h.entries }
      case 'thinking':
        return { id, role: 'thinking', text: h.text, durationMs: h.durationMs }
      case 'question':
        return questionItem(h)
      default:
        return settledCardItem(h, id)
    }
  })
  return forgetAbove(items)
}
