// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { Board } from '@shared/protocol'
import type { BoardShownStatus } from '@shared/board/board-read'
import { useBoard, useBoardHost } from './board-host'
import { useT } from '../../i18n'
import { RailMenu, type MenuPos } from '../sidebar/RailMenu'
import { openBoardTopic } from './board-act'
import { boardFilterTopic, boardHolderKey, boardHolders, type BoardFilter } from './board-filter'
import { BoardMenuChoice, BoardMenuInto, BoardMenuStep } from './BoardMenuStep'
import { BoardTopicPicker } from './BoardTopicPicker'

const STATUSES: readonly BoardShownStatus[] = ['todo', 'in_progress', 'blocked', 'on_hold', 'in_review']

type Step = 'topic' | 'status' | 'typeId' | 'holder'

interface Choice {
  readonly value: string
  readonly label: string
}

function useChoices(board: Board): Record<Exclude<Step, 'topic'>, Choice[]> {
  const t = useT()
  return {
    status: STATUSES.map((status) => ({ value: status, label: t(`board.status.${status}`) })),
    typeId: board.types.map((type) => ({ value: type.id, label: type.name })),
    holder: boardHolders(board).map((h) => ({ value: boardHolderKey(h), label: h.kind === 'user' ? t('board.you') : h.name }))
  }
}

export interface BoardFilterMenuProps {
  board: Board
  pos: MenuPos
  inside: React.RefObject<HTMLElement | null>
  onClose: () => void
}

function TopicStep({ board, onClose }: Pick<BoardFilterMenuProps, 'board' | 'onClose'>) {
  const s = useBoardHost().store.getState
  const picked = useBoard((st) => st.boardFilter.topicId)
  const pick = (topicId: string): void => {
    onClose()
    if (topicId === picked) s().setBoardFilter({ topicId: null })
    else openBoardTopic(s(), topicId)
  }
  return <BoardTopicPicker board={board} picked={picked ?? undefined} onPick={pick} />
}

export function BoardFilterMenu({ board, pos, inside, onClose }: BoardFilterMenuProps) {
  const t = useT()
  const filter = useBoard((s) => s.boardFilter)
  const setBoardFilter = useBoard((s) => s.setBoardFilter)
  const [step, setStep] = useState<Step | null>(null)
  const choices = useChoices(board)
  const names: Record<Step, string> = {
    topic: t('board.filter.topic'),
    status: t('board.filter.status'),
    typeId: t('board.filter.type'),
    holder: t('board.filter.session')
  }
  const picked = (key: Exclude<Step, 'topic'>): string | undefined => choices[key].find((c) => c.value === filter[key])?.label
  const flip = (key: Exclude<Step, 'topic'>, value: string): void =>
    setBoardFilter({ [key]: filter[key] === value ? null : value } as Partial<BoardFilter>)
  const into = (key: Step, value: string | undefined) => <BoardMenuInto label={names[key]} value={value} onOpen={() => setStep(key)} />
  return (
    <RailMenu key={step ?? 'all'} pos={pos} onClose={onClose} beside alsoInside={[inside]} className="ctx-menu bd-menu bd-filter">
      {step ? (
        <BoardMenuStep label={names[step]} onBack={() => setStep(null)}>
          {step === 'topic' ? (
            <TopicStep board={board} onClose={onClose} />
          ) : (
            <div className="bd-picks">
              {choices[step].map((c) => (
                <BoardMenuChoice key={c.value} on={filter[step] === c.value} label={c.label} pick={() => flip(step, c.value)} />
              ))}
            </div>
          )}
        </BoardMenuStep>
      ) : (
        <>
          <BoardMenuChoice on={filter.review} label={t('board.filter.review')} pick={() => setBoardFilter({ review: !filter.review })} />
          <div className="rail-div" />
          {board.topics.length > 0 && into('topic', boardFilterTopic(board, filter)?.name)}
          {into('status', picked('status'))}
          {into('typeId', picked('typeId'))}
          {into('holder', picked('holder'))}
        </>
      )}
    </RailMenu>
  )
}
