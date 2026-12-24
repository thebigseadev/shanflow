// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import type { Board, BoardTopic } from '@shared/protocol'
import { useT } from '../../i18n'
import { openBoardTopic } from './board-act'
import type { BoardStageGroup } from './board-cards'
import { useBoard, useBoardHost, useBoardTopicDone } from './board-host'
import { boardDropLights } from './board-moves'
import type { BoardRow, BoardShown } from './board-rows'
import { BoardHeadGlyph } from './BoardGlyphs'
import { BoardStageCards } from './BoardStageCards'
import { ReviewEye } from './BoardStages'
import { BoardTopicMark } from './marks/BoardTopicMark'
import type { BoardDrag } from './useBoardDrag'
import { BOARD_WINDOW_FROM, CARD_GUESS } from './useCardWindow'
import { useNearRow } from './useNearRow'

const COLUMN = 180
const EMPTY_COLUMN = 104
const DONE_COLUMN = 60
const GAP = 8
const SIDES = 28

function columnsOf(groups: readonly BoardStageGroup[]): React.CSSProperties {
  const widths = groups.map((g) => (g.items.length ? COLUMN : EMPTY_COLUMN))
  const columns = groups.map((g) => (g.items.length ? `minmax(${COLUMN}px, 1fr)` : `${EMPTY_COLUMN}px`))
  const min = widths.reduce((sum, w) => sum + w + GAP, DONE_COLUMN + SIDES)
  return { '--bd-cols': `${columns.join(' ')} ${DONE_COLUMN}px`, '--bd-min': `${min}px` } as React.CSSProperties
}

function StagesHead({ shown: { groups, closed }, litStage }: { shown: BoardShown; litStage: string | null }) {
  const t = useT()
  const setBoardView = useBoard((s) => s.setBoardView)
  return (
    <div className="bd-ln bd-lhead">
      {groups.map(({ stage, items }) => (
        <div key={stage.id} data-stage={stage.id} className={`bd-lst${items.length ? '' : ' none'}${litStage === stage.id ? ' to' : ''}`}>
          <span className="nm">{stage.name}</span>
          <ReviewEye stage={stage} />
          <span className="n">{items.length}</span>
        </div>
      ))}
      <button className="bd-lst none" data-tip={t('board.menu.doneList')} onClick={() => setBoardView('done')}>
        <span className="nm">{t('board.done.title')}</span>
        <span className="n">{closed}</span>
      </button>
    </div>
  )
}

function TopicName({ topic }: { topic: BoardTopic }) {
  const s = useBoardHost().store.getState
  const done = useBoardTopicDone(topic.id)
  return (
    <>
      <button className="nm" onClick={() => openBoardTopic(s(), topic.id)}>
        <BoardTopicMark topic={topic} />
        {topic.name}
      </button>
      <span className="c">{done}</span>
    </>
  )
}

interface RowProps {
  board: Board
  row: BoardRow
  drag: BoardDrag
  above: number
  windowed: boolean
}

function RowCards({ board, row, drag, above, windowed }: RowProps) {
  const ref = useRef<HTMLDivElement>(null)
  const tallest = Math.max(...row.groups.map((g) => g.items.length))
  const { near, height } = useNearRow(ref, { near: above < BOARD_WINDOW_FROM, height: tallest * CARD_GUESS }, windowed)
  const shown = near || row.groups.some((g) => g.items.some((i) => i.number === drag.dragging))
  return (
    <div ref={ref} className="bd-ln bd-lrow" style={shown ? undefined : { height }}>
      {shown && row.groups.map((g) => <BoardStageCards key={g.stage.id} board={board} stage={g.stage} items={g.items} drag={drag} topicId={row.topic?.id ?? null} />)}
    </div>
  )
}

function Row({ allUnfolded, ...props }: RowProps & { allUnfolded: boolean }) {
  const { row, drag } = props
  const { folded } = row
  const t = useT()
  const topicId = row.topic?.id ?? null
  const actOnBoard = useBoard((s) => s.actOnBoard)
  const lit = !!drag.drop && boardDropLights(drag.drop) && drag.over?.topicId === topicId
  return (
    <section className={`bd-lane${folded ? ' shut' : ''}`} aria-label={row.topic?.name ?? t('board.topic.none')}>
      <div className={`bd-lt${lit ? ' to' : ''}`}>
        <button className="cv" disabled={allUnfolded} aria-expanded={!folded} aria-label={t(folded ? 'board.row.show' : 'board.row.hide')} onClick={() => void actOnBoard({ op: 'fold_row', topicId, folded: !folded })}>
          <BoardHeadGlyph kind="chevron" />
        </button>
        {row.topic ? (
          <TopicName topic={row.topic} />
        ) : (
          <>
            <span className="c">{t('board.topic.none')}</span>
            <span className="c">{row.size}</span>
          </>
        )}
      </div>
      {!folded && <RowCards {...props} />}
    </section>
  )
}

export function BoardRows({ board, shown, rows, drag }: { board: Board; shown: BoardShown; rows: BoardRow[]; drag: BoardDrag }) {
  const sizes = rows.map((r) => r.size)
  const above = sizes.map((_, at) => sizes.slice(0, at).reduce((sum, n) => sum + n, 0))
  const windowed = sizes.reduce((sum, n) => sum + n, 0) > BOARD_WINDOW_FROM
  const litStage = drag.drop && boardDropLights(drag.drop) ? drag.over!.stageId : null
  return (
    <div className="bd-lanes" style={columnsOf(shown.groups)}>
      <StagesHead shown={shown} litStage={litStage} />
      {rows.map((row, at) => (
        <Row key={row.topic?.id ?? 'none'} board={board} row={row} drag={drag} above={above[at]!} windowed={windowed} allUnfolded={shown.allUnfolded} />
      ))}
    </div>
  )
}
