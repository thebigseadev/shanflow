// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardRefusal, BoardRefusalReason } from '@shared/protocol'

const BOARD_REFUSAL_TEXT: Record<BoardRefusalReason, string> = {
  board_off: 'The board is off for this project.',
  user_only: 'Only the user can do this on the board.',
  no_such_item: 'The board has no such item.',
  no_such_stage: 'The board has no such stage.',
  no_such_type: 'The board has no such item type.',
  closed: 'The item is closed: it is in the Done list.',
  needs_title: 'An item needs a title.',
  too_long: 'The text is over its limit. Nothing is cut, so shorten it.',
  too_many_outputs: 'A stage’s note holds at most 50 outputs.',
  needs_output: 'This needs at least one output.',
  bad_address: 'An address must be a whole web address, starting with http:// or https://.',
  no_such_output: 'The item has no such output.',
  not_yours: 'A session can only remove outputs it added.',
  stage_not_finished: 'The item hasn’t finished that stage.',
  needs_reason: 'This needs a reason.',
  needs_comment: 'Sending back needs a comment saying what should change.',
  needs_reply: 'A reply needs some words.',
  not_blocked: 'The item isn’t blocked.',
  nobody_to_reply: 'No session blocked this item, so there’s nobody to reply to.',
  block_changed: 'The item was blocked again while you were writing. Read the new reason, then send.',
  on_hold: 'The item is on hold. Take it off hold first.',
  not_on_hold: 'The item isn’t on hold.',
  held_by_other: 'Someone else holds this item.',
  not_holder: 'You don’t hold this item.',
  waiting_for_review: 'The item is waiting for approval. Only its reviewer or the user moves it on.',
  needs_review: 'You can’t skip this stage.',
  not_in_review: 'The item is not waiting for approval.',
  own_review: 'A session can’t review a stage it finished.',
  not_reviewer: 'Only the stage’s reviewer or the user can review it.',
  one_stage_at_a_time: 'Items move forward one stage at a time.',
  stage_not_used: 'This item doesn’t use that stage: its type leaves it out, or it was skipped.',
  stage_passed: 'That stage is already behind the item.',
  not_earlier: 'An item moves back only to an earlier stage. To move it forward, finish its stage.',
  already_there: 'The item is already in that stage.',
  other_stage: 'Both items must be in the same stage.',
  needs_target: 'Items use what you are removing. Choose where they go.',
  no_stages: 'A board needs at least one stage.',
  needs_name: 'A topic needs a name.',
  needs_description:
    'A topic needs a description: what it is for, what belongs in it, and what doesn’t when that could be unclear.',
  topic_exists: 'There’s already a topic with this name.',
  no_such_topic: 'The board has no such topic.'
}

export function boardRefusal(reason: BoardRefusalReason, detail?: string): BoardRefusal {
  const text = BOARD_REFUSAL_TEXT[reason]
  return { reason, message: detail ? `${text} ${detail}` : text }
}
