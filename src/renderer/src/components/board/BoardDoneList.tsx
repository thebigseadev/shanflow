// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { Board, BoardClosed } from '@shared/protocol'
import { boardClosedItems } from '@shared/board/board-read'
import { boardFilterOn, filterBoardItems } from './board-filter'
import { useBoard } from './board-host'
import { useT } from '../../i18n'
import { IconButton, Segmented } from '../controls'
import { BoardClosedCards } from './BoardClosedCards'
import { BoardHeadGlyph } from './BoardGlyphs'

type Closed = BoardClosed['kind']

export function BoardDoneList({ board }: { board: Board }) {
  const t = useT()
  const [picked, setPicked] = useState<Closed | null>(null)
  const setBoardView = useBoard((s) => s.setBoardView)
  const filter = useBoard((s) => s.boardFilter)
  const filtered = boardFilterOn(board, filter)
  const closed = filterBoardItems(board, boardClosedItems(board), filter)
  const count = (k: Closed): number => closed.filter((i) => i.closed?.kind === k).length
  const kind = picked ?? (filtered && !count('done') && count('cancelled') ? 'cancelled' : 'done')
  const items = closed.filter((i) => i.closed?.kind === kind)
  return (
    <>
      <div className="bd-donehead">
        <IconButton variant="ghost" small label={t('board.done.back')} onClick={() => setBoardView('board')}>
          <BoardHeadGlyph kind="back" />
        </IconButton>
        <Segmented<Closed>
          ariaLabel={t('board.done.kind')}
          value={kind}
          onChange={setPicked}
          options={[
            { value: 'done', label: t('board.done.done', { count: count('done') }) },
            { value: 'cancelled', label: t('board.done.cancelled', { count: count('cancelled') }) }
          ]}
        />
      </div>
      {items.length ? (
        <BoardClosedCards key={kind} board={board} items={items} className="bd-donelist" />
      ) : (
        <div className="bd-donelist">
          {filtered ? (
            <div className="bd-bare" role="status">
              {t('board.filter.noMatches')}
            </div>
          ) : (
            <div className="bd-quiet">{t('board.done.none')}</div>
          )}
        </div>
      )}
    </>
  )
}
