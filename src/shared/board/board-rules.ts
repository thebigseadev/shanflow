// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardActor, BoardCommand } from '@shared/protocol'
import { askBoardApproval, finishBoardStage, moveBoardItem, moveBoardItemBack, setBoardStageReview, skipBoardStage } from './board-flow'
import { boardHoldRefusal, putBoardItemOnHold, takeBoardItemOffHold } from './board-hold'
import {
  assignBoardItem,
  cancelBoardItem,
  createBoardItem,
  deleteBoardItem,
  editBoardItem,
  giveUpBoardItem,
  noteOnBoardItem,
  removeBoardOutputs,
  reorderBoardItem,
  setBoardItemStatus,
  takeBoardItem
} from './board-items'
import { approveBoardItem, replyOnBoardItem, sendBackBoardItem } from './board-review'
import { markBoardItemDone, setBoardItemStage } from './board-set-stage'
import { saveBoardStages, saveBoardTypes, switchBoard } from './board-setup'
import { createBoardTopic, deleteBoardTopic, editBoardTopic, foldBoardRow, setBoardItemsTopic, showBoardList } from './board-topics'
import { refuseBoard, type BoardApplyContext, type BoardRuling, type BoardStep } from './board-step'

export type { BoardApplied, BoardApplyContext, BoardReviewEnded, BoardRuling } from './board-step'

type BoardOp = BoardCommand['op']
type BoardCommandRule = { [K in BoardOp]: (step: BoardStep, command: Extract<BoardCommand, { op: K }>) => BoardRuling }

const BOARD_COMMAND_RULES: BoardCommandRule = {
  create: createBoardItem,
  edit: editBoardItem,
  reorder: reorderBoardItem,
  move: moveBoardItem,
  set_stage: setBoardItemStage,
  mark_done: markBoardItemDone,
  move_back: moveBoardItemBack,
  take: takeBoardItem,
  give_up: giveUpBoardItem,
  assign: assignBoardItem,
  set_status: setBoardItemStatus,
  put_on_hold: putBoardItemOnHold,
  take_off_hold: takeBoardItemOffHold,
  reply: replyOnBoardItem,
  note: noteOnBoardItem,
  remove_output: removeBoardOutputs,
  finish: finishBoardStage,
  ask_approval: askBoardApproval,
  skip: skipBoardStage,
  set_review: setBoardStageReview,
  approve: approveBoardItem,
  send_back: sendBackBoardItem,
  cancel: cancelBoardItem,
  delete: deleteBoardItem,
  create_topic: createBoardTopic,
  set_topic: setBoardItemsTopic,
  edit_topic: editBoardTopic,
  delete_topic: deleteBoardTopic,
  fold_row: foldBoardRow,
  show_list: showBoardList,
  switch: switchBoard,
  save_stages: saveBoardStages,
  save_types: saveBoardTypes
}

const USER_ONLY_OPS: ReadonlySet<BoardOp> = new Set<BoardOp>([
  'set_stage',
  'mark_done',
  'reply',
  'set_review',
  'cancel',
  'delete',
  'delete_topic',
  'fold_row',
  'show_list',
  'switch',
  'save_stages',
  'save_types'
])

const SETUP_OPS: ReadonlySet<BoardOp> = new Set<BoardOp>(['switch', 'save_stages', 'save_types'])

export function applyBoardCommand(
  board: Board,
  actor: BoardActor,
  command: BoardCommand,
  context: BoardApplyContext
): BoardRuling {
  if (actor.kind === 'session' && USER_ONLY_OPS.has(command.op)) return refuseBoard('user_only')
  if (!board.on && !SETUP_OPS.has(command.op)) return refuseBoard('board_off')
  const parked = boardHoldRefusal(board, command)
  if (parked) return parked
  const rule = BOARD_COMMAND_RULES[command.op] as (step: BoardStep, command: BoardCommand) => BoardRuling
  return rule({ board, actor, context }, command)
}
