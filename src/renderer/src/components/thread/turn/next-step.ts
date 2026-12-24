// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { NextStep } from '@shared/protocol'
import { isWrapUp } from '@shared/tool-kind'
import { mayBeNextStepReply, nextStepReplyLabel } from '@shared/next-step'
import type { ThreadItem } from '../../../store'
import { sentByYou } from '../../../store/your-messages'
import type { Block } from '../blocks'

type ActionItem = Extract<ThreadItem, { role: 'action' }>
type AskItem = ActionItem & { card: { nextStep: NextStep } }

const isWrapUpItem = (it: ThreadItem): it is ActionItem => it.role === 'action' && isWrapUp(it.card.tool)
const asksNextStep = (it: ThreadItem): it is AskItem => isWrapUpItem(it) && !!it.card.nextStep?.ask

export type NextForm = { id: string; step: NextStep } | undefined
export type NextReply = { step: NextStep; label: string }

export function withoutWrapUp(items: ThreadItem[]): { items: ThreadItem[]; next?: NextForm } {
  if (!items.some(isWrapUpItem)) return { items }
  let next: NextForm
  for (const it of items) if (asksNextStep(it)) next = { id: it.id, step: it.card.nextStep }
  return { items: items.filter((it) => !isWrapUpItem(it)), next }
}

export const lastSettling = (blocks: Block[]): number =>
  blocks.findLastIndex((b) => (b.kind === 'user' ? sentByYou(b.item) : b.items.some(asksNextStep)))

export function nextReply(items: ThreadItem[], sent: ThreadItem): NextReply | undefined {
  if (sent.role !== 'user' || !mayBeNextStepReply(sent.text)) return undefined
  for (let i = items.lastIndexOf(sent) - 1; i >= 0; i--) {
    const it = items[i]!
    const label = asksNextStep(it) && nextStepReplyLabel(it.card.nextStep, sent.text)
    if (label) return { step: it.card.nextStep, label }
  }
  return undefined
}
