// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asSessionId, type FamilyRelation, type SendOutcome, type SentMark } from '@shared/protocol'
import type { AgentResolver } from './tool-format'
import { messageTitle } from './transcript/inject-frame'

const UNSENT = /^(Cancelled|Send cancelled|Not sent yet|Failed|Cannot|Error|Only the main conversation|The message bus is not available)\b/

const nonBlank = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)

export const sendHeld = (sendId: string): string =>
  `Not sent yet — the user hasn't confirmed it and may be away. It goes out if they approve it, so don't send it again; say in your reply that it's waiting for them. (Send id: ${sendId})`

export const heldSendId = (text: string): string | undefined => /^Not sent yet\b.*\(Send id: ([\w-]+)\)$/s.exec(text)?.[1]

export const TRUSTED_NOTE = ' (Sent on trust — no confirm.)'

export function sendOutcome(text: string): string {
  return /^(Queued|Held)\b/.test(text) ? 'queued' : UNSENT.test(text) ? 'not sent' : 'sent'
}

function deliveredAs(text: string): SendOutcome {
  if (text.startsWith('Steered into')) return 'steered'
  if (text.startsWith('Held for')) return 'held'
  if (text.startsWith('Queued')) return text.includes("its engine can't take a message mid-turn") ? 'cantSteer' : 'queued'
  return 'started'
}

export const GUIDELINES_FOLLOW = "\n\nYour message is on its way, so don't send it again."

const outcomeOf = (text: string): string => text.split(GUIDELINES_FOLLOW, 1)[0]!

export const idNote = (id: string): string => ` For later messages, its session id is ${id}.`

function sentTarget(outcome: string): Pick<SentMark, 'targetId' | 'targetTitle'> {
  const title = /^(?:Steered into|Delivered to|Held for|Queued for) "(.*?)"(?:'s running turn| —|\.)/s.exec(outcome)?.[1]
  const id = / For later messages, its session id is ([\w-]+)\./.exec(outcome)?.[1]
  return { ...(title ? { targetTitle: title } : {}), ...(id ? { targetId: asSessionId(id) } : {}) }
}

export function sentMark(text: string): SentMark {
  const relation = sentRelation(text)
  const outcome = outcomeOf(text)
  return { outcome: deliveredAs(outcome), ...(relation ? { relation } : sentOnTrust(text) ? { trusted: true as const } : {}), ...sentTarget(outcome) }
}

export const sentOnTrust = (text: string): boolean => outcomeOf(text).endsWith(TRUSTED_NOTE)

export const FAMILY_NOTE: Record<FamilyRelation, string> = {
  child: ' (Sent to the session you started — no confirm.)',
  parent: ' (Sent to the session that started you — no confirm.)'
}

export function sentRelation(text: string): FamilyRelation | undefined {
  const outcome = outcomeOf(text)
  if (outcome.endsWith(FAMILY_NOTE.child)) return 'child'
  if (outcome.endsWith(FAMILY_NOTE.parent)) return 'parent'
  return undefined
}

export function messageParts(
  toolName: string,
  input: Record<string, unknown> | undefined,
  resolveAgent: AgentResolver = (id) => id
): { recipient?: string; headline?: string } {
  const i = input ?? {}
  const bus = toolName.includes('send_message_to_session')
  if (!bus && toolName !== 'SendMessage') return {}
  const to = nonBlank(bus ? i.target : i.to)?.trim()
  const headline = messageTitle(nonBlank(bus ? i.title : i.summary))
  return {
    ...(to !== undefined ? { recipient: bus ? to : resolveAgent(to) } : {}),
    ...(headline !== undefined ? { headline } : {})
  }
}
