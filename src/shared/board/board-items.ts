// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardCommand, BoardItem, BoardRefusal } from '@shared/protocol'
import { BOARD_LIMITS, boardOutputsRefusal, boardTextOverLimit } from './board-limits'
import { boardItemOutputs, removedBoardOutput, withoutBoardOutputs } from './board-outputs'
import {
  boardActorName,
  boardEditKind,
  boardStageById,
  boardStageName,
  boardStageRecord,
  boardStagesForItem,
  boardTopicById,
  boardTypeOf,
  sameBoardActor,
  type BoardEditKind
} from './board-read'
import { boardRefusal } from './board-refusals'
import { retypedBoardItem } from './board-retype'
import {
  BOARD_UNBLOCKED,
  addOutputsToStage,
  historyLine,
  itemApplied,
  itemAppliedUnlinked,
  refuseBoard,
  thenApply,
  withAnyItem,
  withOpenItem,
  withoutMoveSkips,
  type BoardRuling,
  type BoardStep
} from './board-step'

type Command<K extends BoardCommand['op']> = Extract<BoardCommand, { op: K }>

const EDIT_ACTIONS: Record<BoardEditKind, string> = {
  title: 'Changed the title',
  description: 'Changed the description',
  both: 'Changed the title and description',
  added: 'Added a description'
}

const STATUS_WORDS = { todo: 'To do', in_progress: 'In progress', blocked: 'Blocked' } as const

export const boardStatusAction = (status: keyof typeof STATUS_WORDS): string => `Status: ${STATUS_WORDS[status]}`

export function boardReasonRefusal(reason: string | undefined, label: string): BoardRefusal | undefined {
  if (!reason?.trim()) return boardRefusal('needs_reason')
  return boardTextOverLimit(label, reason, BOARD_LIMITS.textChars)
}

export function createBoardItem(step: BoardStep, command: Command<'create'>): BoardRuling {
  const { board, actor, context } = step
  const title = command.title.trim()
  const description = command.description?.trim() ?? ''
  if (!title) return refuseBoard('needs_title')
  const over = titleOrDescriptionOverLimit(title, description)
  if (over) return { refused: over }
  const type = command.typeId === undefined ? board.types[0] : board.types.find((t) => t.id === command.typeId)
  if (!type) return refuseBoard('no_such_type')
  if (command.topicId !== undefined && !boardTopicById(board, command.topicId)) return refuseBoard('no_such_topic')
  const draft: BoardItem = {
    id: context.newId,
    number: board.nextNumber,
    title,
    description,
    typeId: type.id,
    topicId: command.topicId,
    stageId: '',
    status: 'todo',
    statusAt: context.at,
    createdBy: actor,
    createdAt: context.at,
    updatedAt: context.at,
    stages: {},
    links: []
  }
  const firstStage = boardStagesForItem(board, draft)[0] ?? board.stages[0]
  if (!firstStage) return refuseBoard('no_stages')
  const item = { ...draft, stageId: firstStage.id }
  const grown = { ...board, nextNumber: board.nextNumber + 1, items: [item, ...board.items] }
  return itemApplied({ ...step, board: grown }, item, [historyLine(step, item, 'Created')])
}

export function editBoardItem(step: BoardStep, command: Command<'edit'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => {
    const refused = step.actor.kind === 'session' ? sessionEditRefusal(step, item) : undefined
    if (refused) return refused
    const title = command.title?.trim() ?? item.title
    const description = command.description?.trim() ?? item.description
    if (!title) return refuseBoard('needs_title')
    const over = titleOrDescriptionOverLimit(title, description)
    if (over) return { refused: over }
    const was = {
      ...(title === item.title ? {} : { title: item.title }),
      ...(description === item.description ? {} : { description: item.description })
    }
    const lines = Object.keys(was).length > 0 ? [{ ...historyLine(step, item, EDIT_ACTIONS[boardEditKind(was)]), was }] : []
    const edited = itemAppliedUnlinked(step, { ...item, title, description }, lines)
    const { typeId } = command
    return typeId === undefined ? edited : thenApply(edited, (board) => changeBoardItemType({ ...step, board }, item.number, typeId))
  })
}

function changeBoardItemType(step: BoardStep, itemNumber: number, typeId: string): BoardRuling {
  return withOpenItem(step, itemNumber, (item) => {
    const type = step.board.types.find(({ id }) => id === typeId)
    if (!type) return refuseBoard('no_such_type')
    if (typeId === item.typeId) return itemAppliedUnlinked(step, item, [])
    const retyped = retypedBoardItem(step, item, type)
    if (step.actor.kind === 'session' && item.status === 'in_review' && retyped.stageId !== item.stageId)
      return refuseBoard('waiting_for_review', 'Changing its type would end the review.')
    const types = { from: boardTypeOf(step.board, item)?.name ?? item.typeId, to: type.name }
    const line = { ...historyLine(step, item, `Changed the type from ${types.from} to ${types.to}`), types }
    return itemAppliedUnlinked(step, retyped, [line])
  })
}

const sessionEditRefusal = (step: BoardStep, item: BoardItem): BoardRuling | undefined =>
  item.closed ? refuseBoard('closed', 'It stays as a record.') : heldByOther(step, item)

export function reorderBoardItem(step: BoardStep, command: Command<'reorder'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const rest = step.board.items.filter((i) => i.id !== item.id)
    const at = reorderIndex(rest, item, command.beforeNumber) ?? step.board.items.indexOf(item)
    if (at < 0) return refuseBoard('other_stage')
    rest.splice(at, 0, item)
    return itemApplied({ ...step, board: { ...step.board, items: rest } }, item, [historyLine(step, item, 'Reordered')])
  })
}

const tookLine = (step: BoardStep, item: BoardItem) => historyLine(step, item, 'Took it')

export function takeBoardItem(step: BoardStep, command: Command<'take'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    return heldByOther(step, item) ?? itemApplied(step, { ...item, holder: step.actor }, [tookLine(step, item)])
  })
}

export function giveUpBoardItem(step: BoardStep, command: Command<'give_up'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    if (!item.holder || !sameBoardActor(item.holder, step.actor)) return refuseBoard('not_holder')
    const status = step.actor.kind === 'session' && item.status === 'in_progress' ? 'todo' : item.status
    return itemApplied(step, { ...item, status, holder: undefined }, [historyLine(step, item, 'Gave it up')])
  })
}

export function assignBoardItem(step: BoardStep, command: Command<'assign'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const holder = command.holder ?? undefined
    if (step.actor.kind === 'session') {
      if (holder?.kind !== 'session') return refuseBoard('user_only')
      const refused = heldByOther(step, item)
      if (refused) return refused
    }
    const action = holder ? `Assigned to ${holder.kind === 'user' ? 'You' : holder.name}` : 'Unassigned'
    return itemAppliedUnlinked(step, { ...item, holder }, [historyLine(step, item, action)])
  })
}

export function heldByOther(step: BoardStep, { holder }: BoardItem): BoardRuling | undefined {
  if (!holder || sameBoardActor(holder, step.actor)) return undefined
  return refuseBoard('held_by_other', `It is held by ${boardActorName(holder)}.`)
}

export function setBoardItemStatus(step: BoardStep, command: Command<'set_status'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    if (item.status === 'in_review') return refuseBoard('waiting_for_review')
    const blocked = command.status === 'blocked'
    const over = blocked ? boardReasonRefusal(command.reason, 'The reason') : undefined
    if (over) return { refused: over }
    const block = blocked ? { blockedReason: command.reason?.trim(), blockedBy: step.actor } : BOARD_UNBLOCKED
    const line = historyLine(step, item, boardStatusAction(command.status), block.blockedReason)
    const takes = step.actor.kind === 'session' && command.status === 'in_progress' && !item.holder
    const holder = takes ? step.actor : item.holder
    return itemApplied(step, { ...item, status: command.status, holder, ...block }, takes ? [tookLine(step, item), line] : [line])
  })
}

export function noteOnBoardItem(step: BoardStep, command: Command<'note'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => {
    const { outputs, stageId = item.stageId } = command
    if (item.closed?.kind === 'cancelled') return refuseBoard('closed')
    if (item.closed && !command.stageId) return refuseBoard('closed', 'To add to it, name a stage it finished.')
    if (outputs.length === 0) return refuseBoard('needs_output')
    if (!boardStageById(step.board, stageId)) return refuseBoard('no_such_stage')
    const record = boardStageRecord(item, stageId)
    if ((item.closed || stageId !== item.stageId) && !record.finishedBy) return refuseBoard('stage_not_finished')
    const refused = boardOutputsRefusal(record.outputs.length, outputs)
    if (refused) return { refused }
    const line = historyLine(step, item, `Noted on ${boardStageName(step.board, stageId)}`)
    return itemApplied(step, addOutputsToStage(step, item, stageId, outputs), [line])
  })
}

export function removeBoardOutputs(step: BoardStep, command: Command<'remove_output'>): BoardRuling {
  const { actor, board } = step
  return withAnyItem(step, command.itemNumber, (item) => {
    if (command.outputs.length === 0) return refuseBoard('needs_output')
    const unknown = command.outputs.find((n) => !boardItemOutputs(item).some((output) => output.n === n))
    if (unknown !== undefined) return refuseBoard('no_such_output', `#${item.number} has no output ${unknown}.`)
    const removed = Object.entries(item.stages).flatMap(([stageId, { outputs }]) =>
      outputs.filter((output) => command.outputs.includes(output.n)).map((output) => ({ stageId, output }))
    )
    if (actor.kind === 'session' && removed.some(({ output }) => output.by !== actor.sessionId)) return refuseBoard('not_yours')
    const lines = removed.map(({ stageId, output }) => {
      const { name, detail } = removedBoardOutput(output)
      return historyLine(step, item, `Removed ${name} from ${boardStageName(board, stageId)}`, detail)
    })
    return itemApplied(step, withoutBoardOutputs(item, removed.map(({ output }) => output)), lines)
  })
}

export function cancelBoardItem(step: BoardStep, command: Command<'cancel'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => {
    if (item.closed?.kind === 'cancelled') return refuseBoard('closed')
    const over = boardReasonRefusal(command.reason, 'The reason')
    if (over) return { refused: over }
    const reason = command.reason.trim()
    const closed = { kind: 'cancelled', at: step.context.at, reason } as const
    const left = withoutMoveSkips(step.board, item, item.stageId)
    return itemApplied(step, { ...left, closed, holder: undefined, hold: undefined }, [historyLine(step, item, 'Cancelled', reason)])
  })
}

export function deleteBoardItem(step: BoardStep, command: Command<'delete'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => ({
    board: { ...step.board, items: step.board.items.filter((i) => i.id !== item.id) },
    lines: [historyLine(step, item, 'Deleted')],
    change: { kind: 'removed', itemId: item.id },
    itemNumber: item.number
  }))
}

function titleOrDescriptionOverLimit(title: string, description: string): BoardRefusal | undefined {
  return (
    boardTextOverLimit('The title', title, BOARD_LIMITS.titleChars) ??
    boardTextOverLimit('The description', description, BOARD_LIMITS.textChars)
  )
}

function reorderIndex(rest: BoardItem[], item: BoardItem, beforeNumber: number | undefined): number | undefined {
  const sameStage = (i: BoardItem): boolean => !i.closed && i.stageId === item.stageId
  if (beforeNumber === undefined) {
    const last = rest.map(sameStage).lastIndexOf(true)
    return last < 0 ? undefined : last + 1
  }
  const before = rest.find((i) => i.number === beforeNumber)
  return before && sameStage(before) ? rest.indexOf(before) : -1
}
