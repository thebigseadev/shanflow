// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AppToolDef } from '../../ports'

const NUMBER = z.number().int().describe('The item number, e.g. 12 for #12')

const about = z.string().optional()

const REFUSED = "An output needs its kind's required fields. A build needs its path, and its version goes in its name."

const OUTPUT = z
  .union(
    [
      z.object({ kind: z.literal('file'), path: z.string().describe('Path in the project, e.g. of a spec, design, mockup or screenshot'), about }),
      z.object({ kind: z.literal('commit'), sha: z.string().min(4), about }),
      z.object({ kind: z.literal('branch'), name: z.string(), about }),
      z.object({ kind: z.literal('pull_request'), url: z.string().describe('Of the pull or merge request'), title: z.string(), about }),
      z.strictObject({ kind: z.literal('build'), name: z.string().describe('With its version'), path: z.string(), about }, { error: REFUSED }),
      z.object({
        kind: z.literal('tests'),
        passed: z.number().int(),
        failed: z.number().int(),
        source: z.string().optional().describe('The file or web address they came from'),
        about
      }),
      z.object({ kind: z.literal('link'), url: z.string(), title: z.string(), about }),
      z.object({ kind: z.literal('text'), text: z.string().describe('A note for the user, in plain, short sentences.') })
    ],
    { error: REFUSED }
  )
  .describe('One thing the stage produced. about, on any kind but text: a short line saying what it is, e.g. "Mockup of the empty list"')

export const LIST_SHAPE = {
  stage: z.string().optional().describe('Stage name or id'),
  status: z.enum(['todo', 'in_progress', 'waiting_for_approval', 'blocked', 'in_review', 'on_hold']).optional().describe('in_review: a session reviews it'),
  type: z.string().optional().describe('Item type name or id'),
  topic: z.string().optional().describe('Topic name'),
  session: z.string().optional().describe('Only items this session holds: its name or id'),
  mine: z.boolean().optional().describe('Only items you hold')
}

export const READ_SHAPE = { number: NUMBER }

export const CREATE_SHAPE = {
  title: z.string().describe('At most 200 characters'),
  type: z.string().optional().describe('Item type name or id; the first type when left out'),
  description: z.string().optional(),
  topic: z.string().optional().describe('Topic name')
}

export const UPDATE_SHAPE = {
  number: NUMBER,
  op: z.enum(['take', 'give_up', 'assign', 'status', 'note', 'remove_output', 'skip', 'move_back', 'edit', 'put_on_hold', 'take_off_hold']),
  session: z.string().optional().describe('Required for assign: a session of this project, its name or id'),
  status: z.enum(['todo', 'in_progress', 'waiting_for_approval', 'blocked']).optional().describe('For status'),
  reason: z.string().optional().describe('For status blocked, skip and move_back; optional for put_on_hold'),
  outputs: z.array(OUTPUT).optional().describe('Required for note: at least one. For status waiting_for_approval, what the user should look at, unless the stage has it already'),
  output: z.number().int().optional().describe('Required for remove_output: its number in board_read'),
  stage: z.string().optional().describe('Stage name or id. Required for skip and move_back; for note, the current one when left out'),
  title: z.string().optional().describe('For edit: the new title, at most 200 characters'),
  description: z.string().optional().describe('For edit: the whole new description, at most 4000 characters'),
  type: z.string().optional().describe('For edit: the right item type, its name or id')
}

export const FINISH_SHAPE = { number: NUMBER, outputs: z.array(OUTPUT).describe('What the stage produced. Empty only if you already added all of it to this stage with op note.') }

export const REVIEW_SHAPE = {
  number: NUMBER,
  verdict: z.enum(['approve', 'send_back']),
  comment: z.string().optional().describe('Required to send back: what should change')
}

export const OPEN_SHAPE = { number: NUMBER.optional().describe('Show this item; left out, the board') }

export const TOPICS_SHAPE = { topic: z.string().optional().describe('Topic name, to read that one') }

export const WRITE_TOPIC_SHAPE = {
  op: z.enum(['create', 'edit']),
  name: z.string().describe('The new topic’s name, at most 80 characters; for edit, the topic to change'),
  description: z.string().optional().describe('At most 500 characters. create needs one; edit needs this or a symbol'),
  symbol: z
    .string()
    .optional()
    .describe(
      "A Lucide icon name that suits the topic, e.g. smartphone, database, shield, chart-column, rocket, wrench. If the app doesn't have it, the reply lists the ones it has."
    )
}

export const SET_TOPIC_SHAPE = {
  numbers: z.array(NUMBER).min(1).describe('The items, e.g. [12, 13]'),
  op: z.enum(['put', 'take_out']),
  topic: z.string().optional().describe('Required for put: the topic’s name')
}

export const BOARD_TOOLS: readonly AppToolDef[] = [
  {
    name: 'board_list',
    description:
      "List this project's open board items in priority order: number, type, stage, status, holder, topic and title. Items On hold are parked by choice: don't pick them up. Filters combine. At most 100 per call, with the total.",
    shape: LIST_SHAPE,
    annotations: { title: 'List board items', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'board_read',
    description:
      "Read one board item: its description, when the user wrote it, each stage's notes (numbered outputs, skips, sent-back comments, who finished and approved), holder, topic, links and last 20 history lines.",
    shape: READ_SHAPE,
    annotations: { title: 'Read board item', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'board_create',
    description:
      "Add an item to the board. Give its type: Bug for something that's broken, Feature for something new or a change. It starts in its type's first stage, To do. Before adding, look in board_topics for a topic whose description clearly fits, and name it. If none does, leave topic out. The user reads this too: write plain, short sentences. To say whose work it is, assign it with board_update.",
    shape: CREATE_SHAPE,
    annotations: { title: 'Add board item', openWorldHint: false }
  },
  {
    name: 'board_update',
    description:
      "Change one item. op: take (you hold it), give_up, assign (to a session, when nobody or you hold it), status (blocked needs a reason; waiting_for_approval needs an output or note, already on the stage or in outputs), note (add outputs to the current stage or one the item finished), remove_output (one you added), skip (a stage, with a reason), move_back (to an earlier stage, with a reason, when nobody or you hold it), edit (the title, description or type, when nobody or you hold it), put_on_hold and take_off_hold (park it and resume it, only when the user asks, when nobody or you hold it). Set waiting_for_approval, on any stage, when there is a result and you want the user's yes to it before going on, and blocked when you're stuck on an answer or something missing. Set in_progress only for work you're doing yourself; for another session's work, assign it. While an item is Waiting for approval, don't work on its next stage. Wait until the user approves it on the board. In a reason or a note, say what happened, what's needed and from whom. Skip a stage only when it needs no work, and say why in the reason; if you made or changed anything in it, finish it instead. When a stage's work turns out not to be done, or is faulty, move the item back instead of only noting it. The description says what the item is and what done looks like; progress and who it waits for go in the status and notes, so it doesn't go stale. Correct it when it's wrong, and change the title only when it no longer names the work. Keep what the user wrote unless they ask for the change or it's no longer true. Change the type only when it's wrong, such as a fault filed as a Feature, and leave one the user picked unless they ask: the item's stages follow it, so it can move to a later one.",
    shape: UPDATE_SHAPE,
    annotations: { title: 'Update board item', openWorldHint: false }
  },
  {
    name: 'board_finish',
    description:
      "Finish the item's current stage with its outputs: any documents written or changed and any demo, not only commits. With approval on for the stage, the item is then Waiting for approval, or In review when another session reviews it; otherwise it moves to the next stage. While an item is Waiting for approval, don't work on its next stage. Wait until the user approves it on the board. If the stage needs no work, skip it with board_update instead of finishing it with a note saying so.",
    shape: FINISH_SHAPE,
    annotations: { title: 'Finish board stage', openWorldHint: false }
  },
  {
    name: 'board_review',
    description: "Approve the stage of an item that is In review, or send it back with a comment. Only the stage's reviewer can, never on a stage you finished.",
    shape: REVIEW_SHAPE,
    annotations: { title: 'Review board stage', openWorldHint: false }
  },
  {
    name: 'board_open',
    description: 'Show the board, or one item in it, to the user: when there is something for them to see or decide.',
    shape: OPEN_SHAPE,
    annotations: { title: 'Open board', openWorldHint: false }
  },
  {
    name: 'board_topics',
    description:
      "List this project's topics, which keep related items together: name, count of done items and description, open ones first, at most 50. With topic, read that one and its items with their stages, closed ones too, at most 100. Put a topic's name in quotes when naming it to the user.",
    shape: TOPICS_SHAPE,
    annotations: { title: 'List board topics', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'board_write_topic',
    description:
      "Create a topic, or change one's description or symbol, when the user asks. The description says what the topic is for, what belongs in it, and what doesn't when that could be unclear: agents sort new items by it. Only the user renames or deletes a topic.",
    shape: WRITE_TOPIC_SHAPE,
    annotations: { title: 'Write board topic', openWorldHint: false }
  },
  {
    name: 'board_set_topic',
    description:
      'Put items in a topic, also from another one, or take them out of theirs. Leave an item in the topic it already has unless the user asks.',
    shape: SET_TOPIC_SHAPE,
    annotations: { title: "Set board items' topic", openWorldHint: false }
  }
]
