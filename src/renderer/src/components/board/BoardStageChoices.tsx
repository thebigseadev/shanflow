// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { Board, BoardCommand, BoardItem, BoardStage } from '@shared/protocol'
import { boardStageIndex, boardStageName, boardStagesForItem } from '@shared/board/board-read'
import type { BoardFormAt } from '../../store/slices/board-surface'
import { useT } from '../../i18n'
import { Tick } from '../sidebar/menu-glyphs'
import { refocusCardAfter } from './board-act'
import { useBoardHost } from './board-host'

interface BoardStageChoicesProps {
  board: Board
  item: BoardItem
  at: BoardFormAt
  onClose: () => void
}

function Choice({ on, label, pick }: { on: boolean; label: string; pick: () => void }) {
  return (
    <button role="menuitemradio" aria-checked={on} onClick={pick}>
      <span className="bd-mname">{label}</span>
      <Tick on={on} />
    </button>
  )
}

function Under({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <div className="rail-div" />
      <div role="group" aria-label={label}>
        <div className="bd-mlabel">{label}</div>
        {children}
      </div>
    </>
  )
}

export function BoardStageChoices({ board, item, at, onClose }: BoardStageChoicesProps) {
  const t = useT()
  const s = useBoardHost().store.getState
  const { number: itemNumber, closed, stageId } = item
  const act = (command: BoardCommand): void => {
    const done = s().actOnBoard(command)
    if (at.fromKeyboard) refocusCardAfter(done, itemNumber)
  }
  const choice = (label: string, on: boolean, then: () => void): ReactNode => (
    <Choice
      key={label}
      on={on}
      label={label}
      pick={() => {
        onClose()
        if (!on) then()
      }}
    />
  )
  const stageRow = ({ id, name }: BoardStage): ReactNode =>
    choice(name, !closed && id === stageId, () => act({ op: 'set_stage', itemNumber, toStageId: id }))
  const approves = ({ id }: BoardStage): boolean =>
    !closed && item.status === 'in_review' && boardStageIndex(board, id) > boardStageIndex(board, stageId)
  const stages = boardStagesForItem(board, item)
  const cancelled = closed?.kind === 'cancelled'
  return (
    <>
      {stages.filter((stage) => !approves(stage)).map(stageRow)}
      {stages.some(approves) && <Under label={t('board-item.stage.approveAnd', { stage: boardStageName(board, stageId) })}>{stages.filter(approves).map(stageRow)}</Under>}
      <Under label={t('board-item.stage.closeAs')}>
        {choice(t('board.status.done'), closed?.kind === 'done', () => act({ op: 'mark_done', itemNumber }))}
        {choice(t(cancelled ? 'board.status.cancelled' : 'board-item.stage.cancel'), cancelled, () => s().setBoardForm({ kind: 'cancel', itemNumber, at }))}
      </Under>
    </>
  )
}
