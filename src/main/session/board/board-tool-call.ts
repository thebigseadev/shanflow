// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardActor, BoardCommand, Session } from '@shared/protocol'
import { boardActorName, boardItemByNumber, sameName } from '@shared/board/board-read'
import type { BoardCore } from './board-core'
import type { BoardReads } from './board-reads'
import { boardWhereText } from './board-tool-text'
import { boardStamp } from './board-user-text'

export interface BoardCaller {
  core: BoardCore
  projectId: string
  sessionId: string
  actor: Extract<BoardActor, { kind: 'session' }>
  reads: BoardReads
  projectSessions(): Session[]
  submitted(itemNumber: number): void
}

export const boardStageIdOf = (board: Board, name: string): string =>
  board.stages.find((s) => s.id === name || sameName(s.name, name))?.id ?? name

export const boardTypeIdOf = (board: Board, name: string): string =>
  board.types.find((t) => t.id === name || sameName(t.name, name))?.id ?? name

function onHoldText({ core, projectId }: BoardCaller, command: BoardCommand): string {
  const item = 'itemNumber' in command ? boardItemByNumber(core.get(projectId), command.itemNumber) : undefined
  if (!item?.hold) return ''
  const { by, at, reason } = item.hold
  const who = by.kind === 'user' ? 'The user' : boardActorName(by)
  const why = reason ? `: ${JSON.stringify(reason)}` : ''
  return `#${item.number} is on hold. ${who} parked it, ${boardStamp(at)}${why}. Leave it unless the user asks to resume it.`
}

function unopenedFilesText({ core, projectId, sessionId }: BoardCaller, command: BoardCommand): string {
  const outputs = command.op === 'note' || command.op === 'finish' || command.op === 'ask_approval' ? command.outputs : []
  const unopened = outputs.flatMap((o) => (o.kind === 'file' && !core.opensFile(projectId, sessionId, o.path) ? [JSON.stringify(o.path)] : []))
  if (unopened.length === 0) return ''
  return `The board can’t open ${unopened.join(', ')}, so nothing was changed. A file output must be a file inside the project or your session’s folder. Save it there and give that path.`
}

const ON_ITS_STAGE: ReadonlySet<BoardCommand['op']> = new Set<BoardCommand['op']>(['finish', 'ask_approval', 'skip', 'set_status'])

function movedByUserText({ core, projectId, actor, reads }: BoardCaller, command: BoardCommand): string {
  const board = core.get(projectId)
  const item = 'itemNumber' in command && ON_ITS_STAGE.has(command.op) ? boardItemByNumber(board, command.itemNumber) : undefined
  if (!item) return ''
  const history = core.history(projectId, item.id)
  const move = reads.unseenMove(item.id, actor, history)
  if (!move) return ''
  reads.saw(item.id, actor.sessionId, history)
  const did = `#${item.number} wasn’t changed. You haven’t read it since the user changed it, ${boardStamp(move.at)}: ${move.action}.`
  const now = `It is now ${boardWhereText(board, item)}.`
  return item.closed ? `${did} ${now}` : `${did} ${now} If your update still fits, send it again.`
}

export function applyBoardTool(caller: BoardCaller, command: BoardCommand, reply: (board: Board, itemNumber: number) => string): string {
  const refused = movedByUserText(caller, command) || unopenedFilesText(caller, command)
  if (refused) return refused
  const result = caller.core.apply(caller.actor, caller.projectId, command)
  if (!result.ok) return result.refusal.reason === 'on_hold' ? onHoldText(caller, command) : result.refusal.message
  return reply(caller.core.get(caller.projectId), result.itemNumber ?? 0)
}
