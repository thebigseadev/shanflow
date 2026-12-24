// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PermissionRequest } from '@shared/protocol'

export const EDIT_TOOLS: ReadonlySet<string> = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

export const isClaudeEdit = (r: PermissionRequest): boolean => r.approvalKind === undefined && EDIT_TOOLS.has(r.toolName)

export const CARD_KINDS = {
  'permission.request': 'permission',
  'message.confirm': 'message',
  'message.disambiguate': 'recipient',
  'elicitation.asked': 'mcpInput',
  'start.proposed': 'startSession',
  'schedule.proposed': 'schedule'
} as const

export type CardEvent = Extract<AgentEvent, { type: keyof typeof CARD_KINDS }>
type CardRequest = Extract<AgentEvent, { type: 'permission.request' }>

export const isCard = (e: AgentEvent): e is CardEvent => e.type in CARD_KINDS

export function cardId(e: CardEvent): string {
  if (e.type === 'permission.request') return e.request.id
  return e.type === 'elicitation.asked' ? e.elicitation.requestId : e.requestId
}

const titled = (title: string | undefined, text: string): string => (title ? `${title}\n${text}` : text)

export function phoneCard(e: CardEvent, shares: (projectId: string) => boolean): CardRequest {
  switch (e.type) {
    case 'permission.request':
      return isClaudeEdit(e.request) ? { ...e, request: { ...e.request, canTurn: false, canSession: false } } : e
    case 'message.confirm':
      return denyOnly(e, {
        toolName: 'send_message_to_session',
        approvalKind: 'message',
        summary: shares(e.projectId) ? e.targetTitle : '',
        detail: titled(e.title, e.body)
      })
    case 'message.disambiguate':
      return denyOnly(e, { toolName: 'send_message_to_session', approvalKind: 'message', summary: '', detail: e.query })
    case 'elicitation.asked': {
      const { server, title, message } = e.elicitation
      return denyOnly(e, { toolName: 'elicitation', approvalKind: 'mcpInput', summary: server, detail: titled(title, message) })
    }
    case 'start.proposed': {
      const titles = e.tasks.map((t) => t.title)
      const summary = titles.length === 1 ? titles[0]! : ''
      return denyOnly(e, { toolName: 'start_session', approvalKind: 'startSession', summary, detail: titles.join('\n'), input: { count: titles.length } })
    }
    case 'schedule.proposed': {
      const { action, after } = e.proposal
      return denyOnly(e, { toolName: 'schedule', approvalKind: 'schedule', summary: after.name, detail: after.prompt, input: { action } })
    }
  }
}

function denyOnly(e: CardEvent, card: Omit<PermissionRequest, 'id' | 'input'> & { input?: Record<string, unknown> }): CardRequest {
  return { type: 'permission.request', sessionId: e.sessionId, request: { input: {}, ...card, id: cardId(e), canTurn: false, canSession: false } }
}
