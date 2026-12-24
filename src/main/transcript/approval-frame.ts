// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { LATE_ANSWER_LEAD } from './late-answer-frame'

export const PLAN_APPROVED_LATER = 'The user approved the plan you presented earlier. Go ahead and carry it out.'

const ALLOWED_LEAD = 'The user allowed the request you made earlier ('
const ALLOWED_RE = /^The user allowed the request you made earlier \(.*\)\. Make that call again now — (?:they will confirm it once more|it won't ask a second time)\.$/s

export function allowedLater(label: string, asksAgain: boolean): string {
  const retry = asksAgain ? 'they will confirm it once more' : "it won't ask a second time"
  return `${ALLOWED_LEAD}${label}). Make that call again now — ${retry}.`
}

export const isApprovalPrompt = (text: string): boolean => text === PLAN_APPROVED_LATER || ALLOWED_RE.test(text)

export const isApprovalPreview = (preview: string): boolean =>
  preview.startsWith(LATE_ANSWER_LEAD) || preview.startsWith(ALLOWED_LEAD) || preview === PLAN_APPROVED_LATER || preview.startsWith(`${PLAN_APPROVED_LATER}\n\n`)
