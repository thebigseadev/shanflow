// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import type { Board, BoardActor, BoardItem } from '@shared/protocol'
import { BOARD_USER } from '@shared/board/board-defaults'
import { boardTopicOf, nextBoardStage } from '@shared/board/board-read'
import { useT } from '../../i18n'
import { copyText } from '../lib/clipboard'
import { RailMenu, RailSubMenu, type MenuPos } from '../sidebar/RailMenu'
import { useBoard, useBoardHost, useProjectSessions } from './board-host'
import { useBoardLayout } from './board-layout'
import { BoardMenuInto } from './BoardMenuStep'
import { BoardStageChoices } from './BoardStageChoices'
import { BoardTopicMenu } from './BoardTopicMenu'
import { BoardTypeChoices } from './BoardTypeChoices'

export interface BoardCardMenuProps {
  board: Board
  item: BoardItem
  pos: MenuPos
  onClose: () => void
}

function AssignMenu({ item, onClose }: { item: BoardItem; onClose: () => void }) {
  const t = useT()
  const actOnBoard = useBoard((s) => s.actOnBoard)
  const sessions = useProjectSessions()
  const assign = (holder: BoardActor | null): void => {
    onClose()
    void actOnBoard({ op: 'assign', itemNumber: item.number, holder })
  }
  return (
    <RailSubMenu icon={null} label={t('board.cardMenu.assign')}>
      <button onClick={() => assign(BOARD_USER)}>{t('board.you')}</button>
      <div className="rail-div" />
      {sessions.map((x) => (
        <button key={x.id} onClick={() => assign({ kind: 'session', sessionId: x.id, name: x.title })}>
          {x.title}
        </button>
      ))}
      <div className="rail-div" />
      <button onClick={() => assign(null)}>{t('board.nobody')}</button>
    </RailSubMenu>
  )
}

export function BoardStatusChoices({ item, pos, onClose }: Omit<BoardCardMenuProps, 'board'>) {
  const t = useT()
  const s = useBoardHost().store.getState
  const run = (then: () => void) => () => {
    onClose()
    then()
  }
  const set = (status: 'todo' | 'in_progress') => run(() => void s().actOnBoard({ op: 'set_status', itemNumber: item.number, status }))
  const ask = (kind: 'block' | 'hold') => run(() => s().setBoardForm({ kind, itemNumber: item.number, at: pos }))
  return (
    <>
      <button onClick={set('todo')}>{t('board.status.todo')}</button>
      <button onClick={set('in_progress')}>{t('board.status.in_progress')}</button>
      <button onClick={ask('block')}>{t('board.cardMenu.blocked')}</button>
      <button onClick={ask('hold')}>{t('board.cardMenu.onHold')}</button>
    </>
  )
}

function OpenItems({ board, item, pos, onClose, children }: BoardCardMenuProps & { children: ReactNode }) {
  const t = useT()
  const s = useBoardHost().store.getState
  const form = (kind: 'edit' | 'skip' | 'cancel'): void => {
    onClose()
    s().setBoardForm({ kind, itemNumber: item.number, at: pos })
  }
  const mine = item.holder?.kind === 'user'
  const edit = <button onClick={() => form('edit')}>{t('board.cardMenu.edit')}</button>
  const act = (op: 'take' | 'give_up' | 'take_off_hold'): void => {
    onClose()
    void s().actOnBoard({ op, itemNumber: item.number })
  }
  if (item.hold)
    return (
      <>
        {edit}
        <button onClick={() => act('take_off_hold')}>{t('board.cardMenu.offHold')}</button>
        {children}
      </>
    )
  return (
    <>
      {edit}
      <button onClick={() => act(mine ? 'give_up' : 'take')}>{t(mine ? 'board.cardMenu.giveUp' : 'board.cardMenu.take')}</button>
      <AssignMenu item={item} onClose={onClose} />
      {children}
      <RailSubMenu icon={null} label={t('board.cardMenu.type')}>
        <BoardTypeChoices board={board} item={item} pos={pos} onClose={onClose} />
      </RailSubMenu>
      <RailSubMenu icon={null} label={t('board.cardMenu.status')}>
        <BoardStatusChoices item={item} pos={pos} onClose={onClose} />
      </RailSubMenu>
      <RailSubMenu icon={null} label={t('board.cardMenu.moveTo')}>
        <BoardStageChoices board={board} item={item} at={pos} onClose={onClose} />
      </RailSubMenu>
      <button disabled={!nextBoardStage(board, item)} onClick={() => form('skip')}>
        {t('board.cardMenu.skip')}
      </button>
    </>
  )
}

export function BoardCardMenu(props: BoardCardMenuProps) {
  const { board, item, pos, onClose } = props
  const t = useT()
  const s = useBoardHost().store.getState
  const { openItem } = useBoardLayout()
  const open = useBoard((st) => st.boardItemOpen === item.number)
  const [topics, setTopics] = useState(false)
  const run = (then: () => void) => () => {
    onClose()
    then()
  }
  if (topics) return <BoardTopicMenu key="topics" {...props} />
  const topicRow = board.topics.length > 0 && (
    <BoardMenuInto label={t(boardTopicOf(board, item) ? 'board.cardMenu.topic' : 'board.cardMenu.addToTopic')} onOpen={() => setTopics(true)} />
  )
  return (
    <RailMenu pos={pos} onClose={onClose} className="ctx-menu bd-menu">
      {!open && <button onClick={run(() => openItem(item.number))}>{t('board.cardMenu.open')}</button>}
      {item.closed ? (
        <>
          <button onClick={run(() => void s().actOnBoard({ op: 'set_stage', itemNumber: item.number, toStageId: item.stageId }))}>{t('board.done.reopen')}</button>
          {topicRow}
        </>
      ) : (
        <OpenItems {...props}>{topicRow}</OpenItems>
      )}
      <button onClick={run(() => void copyText(`#${item.number}`))}>
        {t('board.cardMenu.copy')}
        <span className="key">#{item.number}</span>
      </button>
      <div className="rail-div" />
      {!item.closed && <button onClick={run(() => s().setBoardForm({ kind: 'cancel', itemNumber: item.number, at: pos }))}>{t('board.cardMenu.cancel')}</button>}
      <button className="danger" onClick={run(() => s().setBoardForm({ kind: 'delete', itemNumber: item.number }))}>
        {t('board.cardMenu.delete')}
      </button>
    </RailMenu>
  )
}
