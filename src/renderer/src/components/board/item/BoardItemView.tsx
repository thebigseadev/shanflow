// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Board, BoardItem } from '@shared/protocol'
import { boardTopicOf } from '@shared/board/board-read'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { isEditableTarget } from '../../lib/keyboard'
import { useNow } from '../../lib/useNow'
import type { MenuPos } from '../../sidebar/RailMenu'
import { formAt } from '../board-act'
import { useBoardTopicDone } from '../board-host'
import { BoardHeadGlyph } from '../BoardGlyphs'
import { BoardLongText } from '../BoardLongText'
import { BoardTopicMenu } from '../BoardTopicMenu'
import { BoardTopicMark } from '../marks/BoardTopicMark'
import { BoardFoundProvider, useItemFound } from './board-item-found'
import { BoardItemBox } from './BoardItemBox'
import { BoardItemPaneHead } from './BoardItemHead'
import { BoardItemHistory } from './BoardItemHistory'
import { BoardItemOutputs } from './BoardItemOutputs'
import { BoardItemWho } from './BoardItemSession'
import { BoardItemStage } from './BoardItemStage'
import { BoardItemStages } from './BoardItemStages'
import { BoardItemType } from './BoardItemType'

export interface BoardItemViewProps {
  board: Board
  item: BoardItem
  beside: boolean
}

function TopicButton({ board, item }: { board: Board; item: BoardItem }) {
  const t = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<MenuPos | null>(null)
  const topic = boardTopicOf(board, item)
  const done = useBoardTopicDone(topic?.id ?? '')
  if (!board.topics.length) return null
  return (
    <>
      <button
        ref={ref}
        className="bd-act bdi-topic"
        data-tip={topic && `${topic.name} · ${done}`}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        onClick={(e) => setPos(pos ? null : formAt(e.currentTarget, e.detail === 0))}
      >
        {topic && <BoardTopicMark topic={topic} />}
        <span>{topic?.name ?? t('board.cardMenu.addToTopic')}</span>
        <BoardHeadGlyph kind="chevron" />
      </button>
      {pos && <BoardTopicMenu board={board} item={item} pos={pos} visit inside={ref} onClose={() => setPos(null)} />}
    </>
  )
}

function stepByKey(e: KeyboardEvent<HTMLElement>): void {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || isEditableTarget(e.target)) return
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || document.querySelector('.ctx-menu')) return
  e.preventDefault()
  document.querySelector<HTMLElement>(e.key === 'ArrowLeft' ? '.bd-step-previous' : '.bd-step-next')!.click()
}

export function BoardItemView({ board, item, beside }: BoardItemViewProps) {
  const t = useT()
  const now = useNow()
  const titleId = useId()
  return (
    <BoardFoundProvider value={useItemFound(item)}>
      <div className="bdi" tabIndex={-1} role="region" aria-labelledby={titleId} onKeyDown={stepByKey}>
        {beside && <BoardItemPaneHead board={board} item={item} />}
        <div className="bdi-scroll">
          <div className="bdi-body">
            <div className="bdi-traits">
              <TopicButton board={board} item={item} />
              <BoardItemType board={board} item={item} />
              <BoardItemStage board={board} item={item} />
            </div>
            <h2 id={titleId} className="bdi-title" tabIndex={-1}>
              {item.title}
            </h2>
            <BoardItemBox board={board} item={item} />
            {item.description && (
              <section>
                <h3 className="bdi-sh">{t('board-item.desc.title')}</h3>
                <BoardLongText text={item.description} />
              </section>
            )}
            <BoardItemOutputs board={board} item={item} />
            <BoardItemStages board={board} item={item} now={now} />
            <BoardItemHistory item={item} now={now} />
            <div className="bdi-attr bdi-added">
              <span className="bdi-by">{richT(t, 'board-item.who.added', { who: <BoardItemWho who={item.createdBy} /> })}</span>
            </div>
          </div>
        </div>
      </div>
    </BoardFoundProvider>
  )
}
