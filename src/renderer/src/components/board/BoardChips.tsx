// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardTopic } from '@shared/protocol'
import { useBoard } from './board-host'
import { useT } from '../../i18n'
import { boardFilterTopic, boardHolderKey, boardHolders, NO_BOARD_FILTER, type BoardFilter } from './board-filter'
import { BoardHeadGlyph } from './BoardGlyphs'
import { BoardTopicMark } from './marks/BoardTopicMark'

type Chip = [key: keyof BoardFilter, label: string, topic?: BoardTopic]

function useChips(board: Board): Chip[] {
  const t = useT()
  const f = useBoard((s) => s.boardFilter)
  const onDoneList = useBoard((s) => s.boardView === 'done')
  const topic = boardFilterTopic(board, f)
  const holder = boardHolders(board).find((h) => boardHolderKey(h) === f.holder)
  const chips: (Chip | false)[] = [
    onDoneList && !!topic && ['topicId', topic.name, topic],
    f.review && ['review', t('board.filter.review')],
    !!f.status && ['status', t(`board.status.${f.status}`)],
    !!f.typeId && ['typeId', board.types.find((x) => x.id === f.typeId)?.name ?? f.typeId],
    !!f.holder && ['holder', holder?.kind === 'session' ? holder.name : t('board.you')]
  ]
  return chips.filter((c): c is Chip => c !== false)
}

export function BoardChips({ board }: { board: Board }) {
  const t = useT()
  const chips = useChips(board)
  const bandTopicId = useBoard((s) => (s.boardView === 'done' ? null : s.boardFilter.topicId))
  const setBoardFilter = useBoard((s) => s.setBoardFilter)
  if (!chips.length) return null
  return (
    <div className="bd-chips">
      {chips.map(([key, label, topic]) => (
        <span key={key} className="bd-chip">
          {topic && <BoardTopicMark topic={topic} />}
          {label}
          <button aria-label={t('board.filter.remove', { name: label })} data-tip={t('board.filter.remove', { name: label })} onClick={() => setBoardFilter({ [key]: NO_BOARD_FILTER[key] })}>
            <BoardHeadGlyph kind="x" />
          </button>
        </span>
      ))}
      {chips.length > 1 && (
        <button className="bd-clear" onClick={() => setBoardFilter({ ...NO_BOARD_FILTER, topicId: bandTopicId })}>
          {t('board.filter.clear')}
        </button>
      )}
    </div>
  )
}

export function BoardNotice() {
  const t = useT()
  const notice = useBoard((s) => s.boardNotice)
  const clear = useBoard((s) => s.clearBoardNotice)
  if (!notice) return null
  return (
    <div className="bd-notice" role="status">
      <span>{notice}</span>
      <button aria-label={t('board.notice.dismiss')} data-tip={t('board.notice.dismiss')} onClick={clear}>
        <BoardHeadGlyph kind="x" />
      </button>
    </div>
  )
}
