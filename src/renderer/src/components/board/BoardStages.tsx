// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { Board, BoardItem, BoardStage } from '@shared/protocol'
import { useBoard } from './board-host'
import { useT } from '../../i18n'
import type { BoardShown } from './board-rows'
import { BoardEyeGlyph, BoardHeadGlyph } from './BoardGlyphs'
import { BoardClosedCards } from './BoardClosedCards'
import { BoardEmpty, BoardStageCards } from './BoardStageCards'
import type { BoardDrag } from './useBoardDrag'

export function ReviewEye({ stage }: { stage: BoardStage }) {
  const t = useT()
  if (!stage.review) return null
  const who = stage.reviewer.kind === 'user' ? t('board.you') : stage.reviewer.name
  return (
    <span className="bd-eyes" data-tip={t('board.stage.review', { who })}>
      <BoardEyeGlyph />
    </span>
  )
}

export interface BoardStagesProps {
  board: Board
  shown: BoardShown
  drag: BoardDrag
}

const showsEmpty = ({ board, shown }: BoardStagesProps, index: number): boolean =>
  !shown.finished && !shown.filtered && index === 0 && board.items.every((i) => i.closed)

function FinishedGroup({ board, items, allUnfolded }: { board: Board; items: BoardItem[]; allUnfolded: boolean }) {
  const t = useT()
  const [folded, setFolded] = useState(false)
  const shut = folded && !allUnfolded
  return (
    <section className={`bd-grp${shut ? ' shut' : ''}`}>
      <button className="bd-grph" disabled={allUnfolded} aria-expanded={!shut} onClick={() => setFolded(!folded)}>
        <BoardHeadGlyph kind="chevron" />
        {t('board.done.title')}
        <span className="n">{items.length}</span>
      </button>
      {!shut && <BoardClosedCards board={board} items={items} className="bd-cards" />}
    </section>
  )
}

function FinishedColumn({ board, items }: { board: Board; items: BoardItem[] }) {
  const t = useT()
  return (
    <section className={`bd-col${items.length ? '' : ' strip'}`}>
      <header className="bd-colh">
        <span className="nm">{t('board.done.title')}</span>
        <span className="n">{items.length}</span>
      </header>
      {items.length > 0 && <BoardClosedCards board={board} items={items} className="bd-cards" />}
    </section>
  )
}

export function BoardList(props: BoardStagesProps) {
  const { board, shown, drag } = props
  const { groups, finished, closed, filtered, allUnfolded } = shown
  const [folded, setFolded] = useState<Readonly<Record<string, boolean>>>({})
  return (
    <div className="bd-list">
      {groups.map(({ stage, items }, i) => {
        const bare = showsEmpty(props, i)
        const empty = !items.length && !bare
        if (empty && (finished || filtered)) return null
        const shut = !!folded[stage.id] && !allUnfolded
        return (
          <section key={stage.id} className={`bd-grp${empty ? ' empty' : shut ? ' shut' : ''}`} data-stage={stage.id}>
            <button className="bd-grph" disabled={empty || allUnfolded} aria-expanded={!empty && !shut} onClick={() => setFolded({ ...folded, [stage.id]: !shut })}>
              <BoardHeadGlyph kind="chevron" />
              {stage.name}
              <ReviewEye stage={stage} />
              <span className="n">{items.length}</span>
            </button>
            {bare ? <BoardEmpty /> : !empty && !shut && <BoardStageCards board={board} stage={stage} items={items} drag={drag} />}
          </section>
        )
      })}
      {finished
        ? finished.length > 0 && <FinishedGroup board={board} items={finished} allUnfolded={allUnfolded} />
        : (closed > 0 || !filtered) && <DoneGroup count={closed} />}
    </div>
  )
}

function DoneGroup({ count }: { count: number }) {
  const t = useT()
  const setBoardView = useBoard((s) => s.setBoardView)
  return (
    <section className="bd-grp shut">
      <button className="bd-grph" onClick={() => setBoardView('done')}>
        <BoardHeadGlyph kind="chevron" />
        {t('board.done.title')}
        <span className="n">{count}</span>
      </button>
    </section>
  )
}

export function BoardColumns(props: BoardStagesProps) {
  const { board, shown, drag } = props
  const { groups, finished, closed } = shown
  const t = useT()
  const setBoardView = useBoard((s) => s.setBoardView)
  return (
    <div className="bd-cols">
      {groups.map(({ stage, items }, i) => {
        const bare = showsEmpty(props, i)
        const strip = !items.length && !bare
        const over = strip && drag.over?.stageId === stage.id
        return (
          <section key={stage.id} className={`bd-col${strip ? ' strip' : ''}${over ? ' over' : ''}`} data-stage={stage.id}>
            <header className="bd-colh">
              <span className="nm">{stage.name}</span>
              <ReviewEye stage={stage} />
              <span className="n">{items.length}</span>
            </header>
            {bare ? <BoardEmpty /> : <BoardStageCards board={board} stage={stage} items={items} drag={drag} />}
          </section>
        )
      })}
      {finished ? (
        <FinishedColumn board={board} items={finished} />
      ) : (
        <button className="bd-col strip done" data-tip={t('board.menu.doneList')} onClick={() => setBoardView('done')}>
          <span className="bd-colh">
            <span className="nm">{t('board.done.title')}</span>
            <span className="n">{closed}</span>
          </span>
        </button>
      )}
    </div>
  )
}
