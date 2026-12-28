// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { boardTopicNamed } from '@shared/board/board-read'
import { useStore } from '../../../store'
import { boardOnScreen } from '../../../store/dock-visibility'
import { boardProjectId } from '../../../store/slices/board-surface'
import { toolInWindow } from '../../../store/tool-scope'
import { openBoardTopic } from '../../board/board-act'
import { BoardTopicMark } from '../../board/marks/BoardTopicMark'
import { projectBoard } from '../../composer/board-ref-store'
import { activateProps } from '../../lib/activate'
import { useT } from '../../../i18n'

export function showBoardTopic(topicId: string): void {
  const s = useStore.getState()
  const projectId = boardProjectId(s)
  if (projectId && toolInWindow(s, 'board')) return void window.api.openBoardInWindow(projectId, { topicId })
  if (!boardOnScreen(s)) s.summonTool('board')
  openBoardTopic(s, topicId)
}

export function BoardTopicChip({ name }: { name: string }) {
  const t = useT()
  const topic = useStore((s) => {
    const board = projectBoard(s, boardProjectId(s) ?? undefined)
    return board && boardTopicNamed(board, name)
  })
  if (!topic) return <span className="bdt-chip topic">{name}</span>
  return (
    <span className="bdt-chip topic" data-tip={t('thread.board.topicTip', { name })} {...activateProps(() => showBoardTopic(topic.id), 'button')}>
      <BoardTopicMark topic={topic} />
      {name}
    </span>
  )
}
