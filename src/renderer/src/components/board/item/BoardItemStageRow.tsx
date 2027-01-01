// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useState } from 'react'
import type { Board, BoardItem, BoardStageRecord } from '@shared/protocol'
import { boardTypeArticle } from '@shared/board/board-retype'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { ChevronRight } from '../../icons'
import { relTime } from '../../lib/rel-time'
import { formAt } from '../board-act'
import { boardCardMark } from '../board-cards'
import { useBoard, useLive } from '../board-host'
import { BoardGate } from '../BoardGate'
import { BoardStatusMark } from '../marks/BoardStatusMark'
import type { BoardMark } from '../marks/board-mark'
import { boardStatusKey } from '../useEntryWords'
import { boardGroupsApart, boardStageThings, boardThingKey } from './board-item-outputs'
import type { BoardStageRow } from './board-item-stages'
import { BoardItemGroup } from './BoardItemGroup'
import { BoardItemNotes } from './BoardItemNote'
import { BoardItemOutputRow } from './BoardItemOutput'
import { BoardItemQuotes } from './BoardItemQuote'
import { BoardItemWho } from './BoardItemSession'
import { BoardItemStageReview } from './BoardItemStageReview'

const ROW_MARK: Record<Exclude<BoardStageRow['state'], 'current'>, BoardMark> = { done: 'done', skipped: 'skip', later: 'todo' }

interface RowProps {
  board: Board
  item: BoardItem
  row: BoardStageRow
  now: number
}

function Finished({ record: { finishedBy, finishedAt, asked, approvedBy }, now }: { record: BoardStageRecord; now: number }) {
  const t = useT()
  if (!finishedBy) return null
  return (
    <div className="bdi-attr">
      <span className="bdi-by">{richT(t, asked ? 'board-item.stage.asked' : 'board-item.who.finished', { who: <BoardItemWho who={finishedBy} /> })}</span>
      {finishedAt !== undefined && <span className="bdi-age">{relTime(finishedAt, now)}</span>}
      {approvedBy && <span>{approvedBy.kind === 'user' ? t('board-item.stage.approvedByYou') : t('board-item.stage.approved', { name: approvedBy.name })}</span>}
    </div>
  )
}

function Skipped({ skipped: { reason, byType, byMove } }: { skipped: NonNullable<BoardStageRecord['skipped']> }) {
  const t = useT()
  if (byMove) return <p>{byMove.to === 'done' ? t('board-item.stage.youDone') : t('board-item.stage.youMoved', { stage: byMove.stage })}</p>
  if (!byType) return <p>{reason}</p>
  const key = byType.change === 'to' ? 'changedTo' : boardTypeArticle(byType.type) === 'an' ? 'wasAn' : 'wasA'
  return <p>{t(`board-item.stage.${key}`, { type: byType.type })}</p>
}

function StageActs({ item, row }: { item: BoardItem; row: BoardStageRow }) {
  const t = useT()
  const setBoardForm = useBoard((s) => s.setBoardForm)
  const { stage, state, record } = row
  const takesNote = item.closed?.kind !== 'cancelled' && ((state === 'current' && !item.closed) || !!record.finishedBy)
  if (!takesNote) return null
  return (
    <div className="bdi-stacts">
      <button className="bd-act" onClick={(e) => setBoardForm({ kind: 'note', itemNumber: item.number, stageId: stage.id, at: formAt(e.currentTarget, e.detail === 0) })}>
        {t('board-item.stage.addNote')}
      </button>
    </div>
  )
}

function Story({ item, row, now }: Omit<RowProps, 'board'>) {
  const t = useT()
  const { stage, record } = row
  const things = boardStageThings(record)
  const { rows, groups } = boardGroupsApart(things)
  const nothing = !record.outputs.length && !record.sentBack.length && !record.replies?.length && !record.skipped
  return (
    <div className="bdi-story">
      <Finished record={record} now={now} />
      {record.skipped && <Skipped skipped={record.skipped} />}
      {things.length > 0 && (
        <ul className="bdi-ol">
          {rows.map((thing) => (
            <BoardItemOutputRow key={boardThingKey(thing)} itemNumber={item.number} row={thing} />
          ))}
          {groups.map((group) => (
            <BoardItemGroup key={group.kind} itemNumber={item.number} group={group} stages={[]} />
          ))}
        </ul>
      )}
      <BoardItemNotes itemNumber={item.number} record={record} stageName={stage.name} />
      <BoardItemQuotes itemNumber={item.number} record={record} now={now} />
      {nothing && <p>{t('board-item.stage.none')}</p>}
      <StageActs item={item} row={row} />
    </div>
  )
}

export function BoardItemStageRow({ board, item, row, now }: RowProps) {
  const t = useT()
  const running = useLive(item.holder) === 'run'
  const { stage, state, record } = row
  const current = state === 'current'
  const [open, setOpen] = useState(current && record.sentBack.length + (record.replies?.length ?? 0) > 0)
  const wordId = useId()
  const word = {
    done: t('board.status.done'),
    skipped: t('board-item.stage.skipped'),
    later: t('board-item.stage.toCome'),
    current: t(boardStatusKey(board, item))
  }[state]
  return (
    <li className={`bdi-st ${state}`}>
      <div className="bdi-strow">
        <button className="bdi-stage" aria-expanded={open} aria-describedby={wordId} data-tip={stage.description} onClick={() => setOpen(!open)}>
          {current ? <BoardStatusMark {...boardCardMark(board, item, running)} /> : <BoardStatusMark mark={ROW_MARK[state]} />}
          <span className="bdi-stnm">{stage.name}</span>
          {row.review && !row.switchable && <BoardGate stage={stage} />}
        </button>
        {row.switchable && <BoardItemStageReview item={item} row={row} />}
        <span id={wordId} className="bdi-of">
          {word}
        </span>
        <ChevronRight className="bdi-chev" />
      </div>
      {open && <Story item={item} row={row} now={now} />}
    </li>
  )
}
