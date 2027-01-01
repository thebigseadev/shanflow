// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z, type ZodRawShape } from 'zod'
import type { Board, BoardItem, BoardTopic, Session } from '@shared/protocol'
import { boardItemByNumber, boardItemState, boardOpenItems, sameBoardActor, sameName } from '@shared/board/board-read'
import { boardRefusal } from '@shared/board/board-refusals'
import type { AppToolServer, SessionStore } from '../../ports'
import { BOARD_SERVER } from '../../app-mcp-names'
import type { BoardCoreRef } from './board-core'
import { BoardReads } from './board-reads'
import { boardStageIdOf, boardTypeIdOf, type BoardCaller } from './board-tool-call'
import {
  BOARD_TOOLS, CREATE_SHAPE, FINISH_SHAPE, LIST_SHAPE, OPEN_SHAPE, READ_SHAPE, REVIEW_SHAPE, SET_TOPIC_SHAPE, TOPICS_SHAPE, UPDATE_SHAPE,
  WRITE_TOPIC_SHAPE
} from './board-tool-defs'
import { boardListText, boardReadText } from './board-tool-text'
import { finishReply, reviewReply, updateReply } from './board-tool-replies'
import type { BoardWaits } from './board-waits'
import { createReply, setTopicReply, topicsReply, withBoardTopic, writeTopicReply } from './board-topic-replies'

export interface BoardToolDeps {
  core: BoardCoreRef
  sessions: Pick<SessionStore, 'getSession' | 'listSessions'>
  waits?: Pick<BoardWaits, 'start'> | undefined
}

type BoardToolName =
  | 'board_list' | 'board_read' | 'board_create' | 'board_update' | 'board_finish' | 'board_review' | 'board_open'
  | 'board_topics' | 'board_write_topic' | 'board_set_topic'
type BoardToolCall = (caller: BoardCaller, args: Record<string, unknown>) => string
type Args<S extends ZodRawShape> = z.infer<z.ZodObject<S>>

const UNAVAILABLE = "The board isn't available right now."
const NOT_SHOWN = '(not shown: the user is elsewhere)'

function withArgs<S extends ZodRawShape>(tool: string, shape: S, act: (caller: BoardCaller, args: Args<S>) => string): BoardToolCall {
  return (caller, raw) => {
    const parsed = z.object(shape).safeParse(raw)
    return parsed.success ? act(caller, parsed.data) : `Error: invalid arguments for ${tool}.`
  }
}

function listFilters(board: Board, caller: BoardCaller, a: Args<typeof LIST_SHAPE>): Array<(item: BoardItem) => boolean> {
  const { stage, type, status, session } = a
  const holds = (item: BoardItem, who: string): boolean =>
    item.holder?.kind === 'session' && (item.holder.sessionId === who || sameName(item.holder.name, who))
  return [
    ...(stage === undefined ? [] : [(i: BoardItem) => i.stageId === boardStageIdOf(board, stage)]),
    ...(type === undefined ? [] : [(i: BoardItem) => i.typeId === boardTypeIdOf(board, type)]),
    ...(status === undefined ? [] : [(i: BoardItem) => boardItemState(board, i) === (status === 'waiting_for_approval' ? 'waiting' : status)]),
    ...(session === undefined ? [] : [(i: BoardItem) => holds(i, session)]),
    ...(a.mine ? [(i: BoardItem) => !!i.holder && sameBoardActor(i.holder, caller.actor)] : [])
  ]
}

function open(caller: BoardCaller, itemNumber: number | undefined): string {
  const { core, projectId } = caller
  if (itemNumber !== undefined && !boardItemByNumber(core.get(projectId), itemNumber)) return boardRefusal('no_such_item', `#${itemNumber}`).message
  if (core.shownSessionId() !== caller.sessionId) return `Opened the board${itemNumber === undefined ? '' : ` at #${itemNumber}`} ${NOT_SHOWN}`
  core.open(projectId, itemNumber)
  return itemNumber === undefined ? 'Opened the board' : `Opened #${itemNumber}`
}

const BOARD_TOOL_CALLS: Record<BoardToolName, BoardToolCall> = {
  board_list: withArgs('board_list', LIST_SHAPE, (caller, a) => {
    const board = caller.core.get(caller.projectId)
    const filters = listFilters(board, caller, a)
    const list = (topic?: BoardTopic): string =>
      boardListText(board, boardOpenItems(board).filter((item) => (!topic || item.topicId === topic.id) && filters.every((f) => f(item))))
    return a.topic === undefined ? list() : withBoardTopic(board, a.topic, list)
  }),
  board_read: withArgs('board_read', READ_SHAPE, ({ core, projectId, sessionId, reads }, a) => {
    const board = core.get(projectId)
    const item = boardItemByNumber(board, a.number)
    if (!item) return boardRefusal('no_such_item', `#${a.number}`).message
    const history = core.history(projectId, item.id)
    reads.saw(item.id, sessionId, history)
    return boardReadText(board, item, history, core.images(projectId, item.number))
  }),
  board_create: withArgs('board_create', CREATE_SHAPE, createReply),
  board_update: withArgs('board_update', UPDATE_SHAPE, updateReply),
  board_finish: withArgs('board_finish', FINISH_SHAPE, finishReply),
  board_review: withArgs('board_review', REVIEW_SHAPE, reviewReply),
  board_open: withArgs('board_open', OPEN_SHAPE, (caller, a) => open(caller, a.number)),
  board_topics: withArgs('board_topics', TOPICS_SHAPE, topicsReply),
  board_write_topic: withArgs('board_write_topic', WRITE_TOPIC_SHAPE, writeTopicReply),
  board_set_topic: withArgs('board_set_topic', SET_TOPIC_SHAPE, setTopicReply)
}

const isBoardToolName = (tool: string): tool is BoardToolName => Object.hasOwn(BOARD_TOOL_CALLS, tool)

class BoardTools {
  private readonly reads = new BoardReads()

  public constructor(private readonly deps: BoardToolDeps) {}

  public call(origin: string, tool: string, args: Record<string, unknown>): string {
    const core = this.deps.core.current
    const session = this.deps.sessions.getSession(origin)
    if (!core || !session) return UNAVAILABLE
    if (!core.isOn(session.projectId)) return boardRefusal('board_off').message
    if (!isBoardToolName(tool)) return `Error: unknown tool "${tool}" on ${BOARD_SERVER}.`
    const actor = { kind: 'session' as const, sessionId: session.id, name: session.title }
    const { projectId } = session
    const projectSessions = (): Session[] => this.deps.sessions.listSessions().filter((s) => s.projectId === projectId)
    const submitted = (itemNumber: number): void => this.deps.waits?.start(session.id, projectId, itemNumber)
    return BOARD_TOOL_CALLS[tool]({ core, projectId, sessionId: session.id, actor, reads: this.reads, projectSessions, submitted }, args)
  }
}

export function boardToolServer(deps: BoardToolDeps): AppToolServer {
  const tools = new BoardTools(deps)
  return { name: BOARD_SERVER, tools: BOARD_TOOLS, call: async (origin, tool, args) => tools.call(origin, tool, args) }
}
