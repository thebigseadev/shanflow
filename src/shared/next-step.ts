// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { NextStep, NextStepAction, NextStepButton } from './protocol'

const ACTIONS: readonly NextStepAction[] = ['create_pr']
const MAX_BUTTONS = 2
const INVISIBLE = /[\p{Cf}\p{Cc}\u115F\u1160\u3164\uFFA0]/u

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function button(raw: unknown): NextStepButton | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const { label, action } = raw as Record<string, unknown>
  if (action !== undefined)
    return ACTIONS.includes(action as NextStepAction) ? { action: action as NextStepAction } : undefined
  const l = text(label)
  return l && !/^[/!]/.test(l) && !INVISIBLE.test(l) ? { label: l } : undefined
}

export function parseNextStep(args: unknown): NextStep | undefined {
  if (typeof args !== 'object' || args === null) return undefined
  const a = args as Record<string, unknown>
  const recap = text(a.recap)
  if (!recap) return undefined
  const ask = text(a.ask)
  const actions = Array.isArray(a.actions) ? a.actions : []
  const buttons = actions.flatMap((b) => button(b) ?? []).slice(0, MAX_BUTTONS)
  return ask ? { recap, ask, buttons } : { recap, buttons }
}

const ARROW = '\n→ '

const replyHead = (step: NextStep): string => `${step.ask ?? ''}\n${step.recap}${ARROW}`

export const mayBeNextStepReply = (text: string): boolean => text.includes(ARROW)

export function nextStepReplyText(step: NextStep, label: string): string {
  return replyHead(step) + label
}

export function nextStepReplyLabel(step: NextStep, text: string): string | undefined {
  if (!step.ask || !text.startsWith(replyHead(step))) return undefined
  const label = text.slice(replyHead(step).length)
  return label && !label.includes('\n') ? label : undefined
}
