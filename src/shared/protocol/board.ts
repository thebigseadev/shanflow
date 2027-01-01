// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardTopicSymbol } from '../board/board-topic-symbols'
import type { BoardAnswerImage, BoardImage, BoardImageFile } from './board-images'
import type { GitCommit } from './changes'

export type BoardActor = { kind: 'user' } | { kind: 'session'; sessionId: string; name: string }

export type BoardItemStatus = 'todo' | 'in_progress' | 'blocked' | 'in_review'

export type BoardOutputDraft = { about?: string | undefined } & (
  | { kind: 'file'; path: string }
  | { kind: 'commit'; sha: string; subject?: string | undefined }
  | { kind: 'branch'; name: string }
  | { kind: 'pull_request'; url: string; title: string }
  | { kind: 'build'; name: string; version?: string | undefined; path?: string | undefined }
  | { kind: 'tests'; passed: number; failed: number; source?: string | undefined }
  | { kind: 'link'; url: string; title: string }
  | { kind: 'text'; text: string }
)

export type BoardOutput = BoardOutputDraft & { n: number; by?: string | undefined }

export interface BoardOutputFound {
  n: number
  path?: string | undefined
  inFolder?: true | undefined
  missing?: true | undefined
  commit?: GitCommit | undefined
}

export interface BoardNamed extends Omit<BoardOutputFound, 'n' | 'inFolder' | 'missing'> {
  word: string
}

export interface BoardStage {
  id: string
  name: string
  description?: string | undefined
  review: boolean
  reviewer: BoardActor
}

export interface BoardType {
  id: string
  name: string
  stageIds: string[]
}

export interface BoardSentBack {
  by: BoardActor
  comment: string
  at: number
  images?: BoardImage[] | undefined
}

export interface BoardReply {
  by: BoardActor
  text: string
  at: number
  images?: BoardImage[] | undefined
}

export interface BoardTypeSkip {
  change: 'to' | 'from'
  type: string
}

export type BoardMoveSkip = { to: 'stage'; stage: string } | { to: 'done' }

export interface BoardStageRecord {
  outputs: BoardOutput[]
  skipped?: { reason: string; by: BoardActor; byType?: BoardTypeSkip | undefined; byMove?: BoardMoveSkip | undefined } | undefined
  review?: boolean | undefined
  finishedBy?: BoardActor | undefined
  finishedAt?: number | undefined
  asked?: boolean | undefined
  approvedBy?: BoardActor | undefined
  sentBack: BoardSentBack[]
  movedBack?: boolean | undefined
  replies?: BoardReply[] | undefined
}

export interface BoardClosed {
  kind: 'done' | 'cancelled'
  at: number
  reason?: string | undefined
}

export interface BoardHold {
  by: BoardActor
  at: number
  reason?: string | undefined
}

export interface BoardLink {
  kind: 'session' | 'branch' | 'commit'
  ref: string
}

export interface BoardTopic {
  id: string
  name: string
  description: string
  symbol: string
  color: number
}

export interface BoardItem {
  id: string
  number: number
  title: string
  description: string
  typeId: string
  topicId?: string | undefined
  stageId: string
  status: BoardItemStatus
  statusAt?: number | undefined
  blockedReason?: string | undefined
  blockedBy?: BoardActor | undefined
  hold?: BoardHold | undefined
  closed?: BoardClosed | undefined
  holder?: BoardActor | undefined
  createdBy: BoardActor
  createdAt: number
  updatedAt: number
  stages: Record<string, BoardStageRecord>
  lastOutput?: number | undefined
  links: BoardLink[]
}

export interface BoardListView {
  by: 'topics' | 'stages'
  heads: Record<string, boolean>
}

export interface Board {
  version: 1
  on: boolean
  nextNumber: number
  stages: BoardStage[]
  types: BoardType[]
  topics: BoardTopic[]
  foldedRows?: (string | null)[] | undefined
  list?: BoardListView | undefined
  items: BoardItem[]
}

export type BoardItemText = Pick<BoardItem, 'title' | 'description'>

export interface BoardHistoryLine {
  at: number
  itemId: string
  actor: BoardActor
  action: string
  detail?: string | undefined
  was?: Partial<BoardItemText> | undefined
  types?: { from: string; to: string } | undefined
  images?: number | undefined
}

export interface BoardStageDraft {
  id?: string | undefined
  name: string
  description?: string | undefined
  review: boolean
  reviewer: BoardActor
}

export interface BoardTypeDraft {
  id?: string | undefined
  name: string
  stageIds: string[]
}

export type BoardCommand =
  | { op: 'create'; title: string; typeId?: string | undefined; description?: string | undefined; topicId?: string | undefined }
  | { op: 'edit'; itemNumber: number; title?: string | undefined; description?: string | undefined; typeId?: string | undefined }
  | { op: 'reorder'; itemNumber: number; beforeNumber?: number | undefined }
  | { op: 'move'; itemNumber: number; toStageId: string; outputs?: BoardOutputDraft[] | undefined }
  | { op: 'set_stage'; itemNumber: number; toStageId: string }
  | { op: 'mark_done'; itemNumber: number }
  | { op: 'move_back'; itemNumber: number; toStageId: string; reason: string }
  | { op: 'take'; itemNumber: number }
  | { op: 'give_up'; itemNumber: number }
  | { op: 'assign'; itemNumber: number; holder: BoardActor | null }
  | { op: 'set_status'; itemNumber: number; status: 'todo' | 'in_progress' | 'blocked'; reason?: string | undefined }
  | { op: 'put_on_hold'; itemNumber: number; reason?: string | undefined }
  | { op: 'take_off_hold'; itemNumber: number }
  | { op: 'reply'; itemNumber: number; text: string; to: BoardActor; reason: string | undefined }
  | { op: 'note'; itemNumber: number; outputs: BoardOutputDraft[]; stageId?: string | undefined }
  | { op: 'remove_output'; itemNumber: number; outputs: number[] }
  | { op: 'finish'; itemNumber: number; outputs: BoardOutputDraft[] }
  | { op: 'ask_approval'; itemNumber: number; outputs: BoardOutputDraft[] }
  | { op: 'skip'; itemNumber: number; stageId: string; reason: string }
  | { op: 'set_review'; itemNumber: number; stageId: string; review: boolean }
  | { op: 'approve'; itemNumber: number; comment?: string | undefined }
  | { op: 'send_back'; itemNumber: number; comment: string }
  | { op: 'cancel'; itemNumber: number; reason: string }
  | { op: 'delete'; itemNumber: number }
  | { op: 'create_topic'; name: string; description: string; symbol?: BoardTopicSymbol | undefined }
  | { op: 'set_topic'; itemNumbers: number[]; topicId: string | null }
  | {
      op: 'edit_topic'
      topicId: string
      name?: string | undefined
      description?: string | undefined
      symbol?: BoardTopicSymbol | undefined
    }
  | { op: 'delete_topic'; topicId: string }
  | { op: 'fold_row'; topicId: string | null; folded: boolean }
  | ({ op: 'show_list' } & Partial<BoardListView>)
  | { op: 'switch'; on: boolean }
  | { op: 'save_stages'; stages: BoardStageDraft[]; moveItemsTo?: Record<string, string> | undefined }
  | { op: 'save_types'; types: BoardTypeDraft[]; moveItemsTo?: Record<string, string> | undefined }

export type BoardRefusalReason =
  | 'board_off'
  | 'user_only'
  | 'no_such_item'
  | 'no_such_stage'
  | 'no_such_type'
  | 'closed'
  | 'needs_title'
  | 'too_long'
  | 'too_many_outputs'
  | 'needs_output'
  | 'bad_address'
  | 'no_such_output'
  | 'not_yours'
  | 'stage_not_finished'
  | 'needs_reason'
  | 'needs_comment'
  | 'needs_reply'
  | 'not_blocked'
  | 'nobody_to_reply'
  | 'block_changed'
  | 'on_hold'
  | 'not_on_hold'
  | 'held_by_other'
  | 'not_holder'
  | 'waiting_for_review'
  | 'needs_review'
  | 'not_in_review'
  | 'own_review'
  | 'not_reviewer'
  | 'one_stage_at_a_time'
  | 'stage_not_used'
  | 'stage_passed'
  | 'not_earlier'
  | 'already_there'
  | 'other_stage'
  | 'needs_target'
  | 'no_stages'
  | 'needs_name'
  | 'needs_description'
  | 'topic_exists'
  | 'no_such_topic'

export interface BoardRefusal {
  reason: BoardRefusalReason
  message: string
}

export type BoardApplyResult = { ok: true; itemNumber?: number | undefined } | { ok: false; refusal: BoardRefusal }

export type BoardConfig = Pick<Board, 'on' | 'stages' | 'types'>

export type BoardChange =
  | { kind: 'item'; item: BoardItem; index: number }
  | { kind: 'removed'; itemId: string }
  | { kind: 'config'; config: BoardConfig; items: BoardItem[] }
  | { kind: 'topics'; topics: BoardTopic[]; items: BoardItem[] }
  | { kind: 'folds'; foldedRows: (string | null)[] }
  | { kind: 'list'; list: BoardListView }

export type BoardTarget = { itemNumber: number } | { topicId: string }

export interface BoardApi {
  boardGet(projectId: string): Promise<Board>
  boardHistory(projectId: string, itemId: string, limit?: number): Promise<BoardHistoryLine[]>
  boardApply(projectId: string, command: BoardCommand, images?: BoardAnswerImage[]): Promise<BoardApplyResult>
  boardImages(projectId: string, itemNumber: number): Promise<BoardImageFile[]>
  boardOutputs(projectId: string, itemNumber: number): Promise<BoardOutputFound[]>
  boardNamed(projectId: string, words: string[]): Promise<BoardNamed[]>
  showBoardOutput(projectId: string, itemNumber: number, output: number): Promise<void>
  openBoardInWindow(projectId: string, target: BoardTarget): Promise<boolean>
}

export type BoardEvent =
  | { type: 'board.changed'; projectId: string; change: BoardChange }
  | { type: 'board.open'; projectId: string; itemNumber?: number | undefined }

export type BoardWindowPush =
  | { tool: 'board'; kind: 'changed'; change: BoardChange }
  | ({ tool: 'board'; kind: 'open' } & BoardTarget)
