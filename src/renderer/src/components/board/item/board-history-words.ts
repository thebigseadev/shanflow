// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from '@shared/i18n'
import type { T } from '../../../i18n'

type DidKey = Extract<MessageKey, `board-item.history.did.${string}`>

const SENTENCES: readonly (readonly [RegExp, DidKey])[] = [
  [/^Created$/, 'board-item.history.did.created'],
  [/^Took it$/, 'board-item.history.did.took'],
  [/^Gave it up$/, 'board-item.history.did.gaveUp'],
  [/^Assigned to You$/, 'board-item.history.did.assignedYou'],
  [/^Assigned to (?<name>.+)$/, 'board-item.history.did.assigned'],
  [/^Unassigned$/, 'board-item.history.did.unassigned'],
  [/^Status: To do$/, 'board-item.history.did.todo'],
  [/^Status: In progress$/, 'board-item.history.did.inProgress'],
  [/^Status: Blocked$/, 'board-item.history.did.blocked'],
  [/^Noted on (?<name>.+)$/, 'board-item.history.did.noted'],
  [/^Removed (?<output>.+) from (?<name>.+)$/, 'board-item.history.did.removed'],
  [/^Finished (?<name>.+)$/, 'board-item.history.did.finished'],
  [/^Approved (?<name>.+) \(moved\)$/, 'board-item.history.did.approvedMoved'],
  [/^Approved (?<name>.+)$/, 'board-item.history.did.approved'],
  [/^Sent back (?<name>.+)$/, 'board-item.history.did.sentBack'],
  [/^Replied$/, 'board-item.history.did.replied'],
  [/^Skipped (?<name>.+)$/, 'board-item.history.did.skipped'],
  [/^Moved back to (?<name>.+)$/, 'board-item.history.did.movedBack'],
  [/^Asked for approval of (?<name>.+)$/, 'board-item.history.did.asked'],
  [/^Turned (?:approval|review) on for (?<name>.+)$/, 'board-item.history.did.reviewOn'],
  [/^Turned (?:approval|review) off for (?<name>.+)$/, 'board-item.history.did.reviewOff'],
  [/^Moved to (?<name>.+) \(stage removed\)$/, 'board-item.history.did.stageRemoved'],
  [/^Type changed to (?<name>.+) \(type removed\)$/, 'board-item.history.did.typeRemoved'],
  [/^Added to a topic$/, 'board-item.history.did.addedToTopic'],
  [/^Moved to another topic$/, 'board-item.history.did.movedTopic'],
  [/^Moved to (?<name>.+)$/, 'board-item.history.did.movedTo'],
  [/^Marked Done$/, 'board-item.history.did.markedDone'],
  [/^Taken out of its topic$/, 'board-item.history.did.leftTopic'],
  [/^Topic deleted$/, 'board-item.history.did.topicDeleted'],
  [/^Edited$/, 'board-item.history.did.edited'],
  [/^Reordered$/, 'board-item.history.did.reordered'],
  [/^Cancelled$/, 'board-item.history.did.cancelled'],
  [/^Reopened$/, 'board-item.history.did.reopened'],
  [/^Reopened in (?<name>.+)$/, 'board-item.history.did.reopenedIn']
]

const TOLD = /^(?<action>.+) · told (?<name>.+)$/

function sentence(t: T, action: string): string {
  for (const [pattern, key] of SENTENCES) {
    const found = pattern.exec(action)
    if (found) return t(key, { name: '', output: '', ...found.groups })
  }
  return action
}

export function boardHistoryWords(t: T, action: string): string {
  const told = TOLD.exec(action)?.groups
  return told ? t('board-item.history.told', { did: sentence(t, told.action!), name: told.name! }) : sentence(t, action)
}
