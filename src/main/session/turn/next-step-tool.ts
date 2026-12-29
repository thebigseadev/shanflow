// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import { parseNextStep } from '@shared/next-step'
import type { AppToolDef, AppToolReply, AppToolServer } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import type { BoardWaits } from '../board/board-waits'

const MAX_ASK = 100
const MAX_RECAP = 300
const MAX_LABEL = 24
const MAX_LABEL_WORDS = 4
const MAX_BUTTONS = 2

const BUTTON = z.object({
  label: z
    .string()
    .optional()
    .describe(
      'For a reply button: what the user says back to you when they click it. 1–3 words (4 if 3 can\'t say it), at most 24 characters, e.g. "Yes, fix it", "Not now", in the user\'s language. Never starts with / or !.'
    ),
  action: z
    .enum(['create_pr'])
    .optional()
    .describe(
      "Leave it out for a reply button; never send null. `create_pr` makes the button run an app action instead: it opens the app's pull-request form for the user to check and confirm. Offer it only once the work the user asked for is done, not again on every turn after, and only in a session that runs in its own worktree: elsewhere the button isn't drawn."
    )
})

const WRAP_UP_SHAPE = {
  ask: z
    .string()
    .optional()
    .describe(
      "Only when the next move is the user's call; leave it out otherwise. One short sentence with the single decision the user must make: an approach to choose, or a go-ahead to fix, commit, push, send or post. One decision only: if it joins two actions with \"and\", ask the one that matters now. No reasons and no options in it: reasons go in your closing message, and the buttons are the options. The form is drawn under that message, so what it holds is \"above\", not \"below\". Needs `actions`. At most 100 characters, in the user's language."
    ),
  actions: z
    .array(BUTTON)
    .optional()
    .describe(
      '1–2 buttons that answer `ask`, your recommendation first (drawn as the main button). Add a second only when the user might realistically pick it instead, not a menu of everything you mentioned. Never offer again something the user passed over (they wrote their own message instead of clicking), here or in your closing message, unless it has changed or they raise it.'
    ),
  recap: z
    .string()
    .describe(
      'What is now true or changed, then where things stand, naming anything not done or not checked. Start with the result, not the request. 2–3 short sentences, about 40 words, at most 300 characters; detail belongs in your closing message. No recommendations. Written in the user\'s language.'
    )
}

export const WRAP_UP_TOOLS: readonly AppToolDef[] = [
  {
    name: 'wrap_up',
    description:
      "Fills the next-step form for the end of your turn: a recap, plus one question with answer buttons when the user has something to decide or do. The form is shown only with a question: with nothing pending, send the recap alone.\nWhen: once in every turn that edits a file, or runs two or more commands, searches or file reads in all, whoever started it (the user, another session's message or a session's report), questions included; a turn that kept a task list calls it too. Only a turn with no edits, at most one command, search or read, and no task list skips it, and never when your reply names a follow-up: offer it here, or as a `start_session` card when the nested-session rules give it one, and still call this; a follow-up on a card is already asked, so don't ask it again here.\nOrder: call it when the work is done (alongside the task list's last `update_plan`, if you kept one), then write your closing message as plain text, the last thing in the turn, with no tool calls after it. That message is your full answer; the recap doesn't replace it. Text written before the call may reach the user only as a short summary. A message the user sends mid-turn gets a reply right away instead: very concise plain text before your next tool call, without calling this yet.\nThe result says whether the form shows your question; in the closing message, ask only what the form doesn't. Write `recap` last. In `ask` and `recap`, call the user \"you\" and yourself \"I\"; write each button label as the user's reply to you. Write all three in the user's language: the one they write to you in, never that of tool output, code, quoted text, app notes or another session's message.",
    shape: WRAP_UP_SHAPE,
    annotations: { title: 'Wrap up', readOnlyHint: true, openWorldHint: false },
    alwaysLoad: true
  }
]

const NO_RECAP =
  'Error: `recap` is missing or empty, so nothing was shown. Call wrap_up again with a recap: what is true now and where things stand.'
const SHOWN = 'The form shows your question.'
const NOTHING_PENDING = 'No question, so no form is shown.'
const NO_BUTTONS =
  'It has no buttons: a question needs at least one usable button in `actions` ({"label": "Yes, do it"}). Don\'t call wrap_up again; next time, when nothing is left for the user, send the recap alone.'
const CLOSE =
  'Now write your closing message, with no more tool calls: your full answer to the user, the last thing in this turn.'
const CLOSE_SHOWN = `${CLOSE} Don't ask the form's question again.`
const CLOSE_NOT_SHOWN = `${CLOSE} If you still have a question for the user, ask it there.`

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function labelsOf(actions: unknown[]): string[] {
  return actions.flatMap((a) => {
    const label = typeof a === 'object' && a !== null && !('action' in a) ? str((a as { label?: unknown }).label) : ''
    return label ? [label] : []
  })
}

function advice(args: Record<string, unknown>): string[] {
  const actions = Array.isArray(args.actions) ? args.actions : []
  const labels = labelsOf(actions)
  return [
    ...(str(args.ask).length > MAX_ASK ? [`The ask is over ${MAX_ASK} characters: one short sentence.`] : []),
    ...(actions.length > MAX_BUTTONS ? [`Only the first ${MAX_BUTTONS} buttons are drawn.`] : []),
    ...(labels.some((l) => l.length > MAX_LABEL || l.split(/\s+/).length > MAX_LABEL_WORDS)
      ? [`A button label is too long: 1–3 words, at most ${MAX_LABEL} characters.`]
      : []),
    ...(labels.some((l) => /^[/!]/.test(l)) ? ['A label starting with / or ! is not drawn.'] : []),
    ...(str(args.recap).length > MAX_RECAP
      ? [`The recap is over ${MAX_RECAP} characters: two or three short sentences.`]
      : [])
  ]
}

export function wrapUpReply(args: Record<string, unknown>): string {
  const step = parseNextStep(args)
  if (!step) return NO_RECAP
  const shown = step.ask !== undefined
  const head = !shown ? NOTHING_PENDING : step.buttons.length ? SHOWN : `${SHOWN} ${NO_BUTTONS}`
  return [head, ...advice(args), shown ? CLOSE_SHOWN : CLOSE_NOT_SHOWN].join('\n')
}

const alreadyAsked = (itemNumber: number): AppToolReply => ({
  text: `Not shown yet: #${itemNumber}'s approval is already asked on the board. If your question is a different one, call wrap_up again with it now. If not, write your closing message.`,
  error: 'already_asked'
})

function answer(origin: string, args: Record<string, unknown>, waits: Pick<BoardWaits, 'take'> | undefined): string | AppToolReply {
  const waiting = parseNextStep(args)?.ask === undefined ? undefined : waits?.take(origin)
  return waiting === undefined ? wrapUpReply(args) : alreadyAsked(waiting)
}

export function nextStepToolServer(waits?: Pick<BoardWaits, 'take'>): AppToolServer {
  return {
    name: MESSAGE_BUS_SERVER,
    tools: WRAP_UP_TOOLS,
    call: async (origin, tool, args) =>
      tool === 'wrap_up' ? answer(origin, args, waits) : `Error: unknown tool "${tool}" on ${MESSAGE_BUS_SERVER}.`
  }
}
