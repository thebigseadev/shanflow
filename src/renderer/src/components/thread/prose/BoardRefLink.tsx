// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, useContext, type ReactNode } from 'react'
import type { Board } from '@shared/protocol'
import { boardItemByNumber, boardStageName, boardTopicCount } from '@shared/board/board-read'
import { boardDoneWords } from '../../board/board-host'
import { boardStatusKey } from '../../board/useEntryWords'
import { activateProps } from '../../lib/activate'
import { useT } from '../../../i18n'
import { syncSpawnMount } from './stream-spawn'
import type { LeadAttrs } from './ThreadLink'

export interface BoardRefs {
  readonly board: Board | undefined
  readonly openItem: (itemNumber: number) => void
  readonly openTopic: (topicId: string) => void
}

export const BoardRefContext = createContext<BoardRefs | null>(null)

export interface BoardRefAttrs {
  'data-board-item'?: string
  'data-board-topic'?: string
}

interface RefProps {
  refs: BoardRefs
  name: string
  lead: LeadAttrs
  children: ReactNode
}

function ItemRef({ refs: { board, openItem }, name, lead, children }: RefProps) {
  const t = useT()
  if (!board || (board.on && !name)) return <span className="board-ref-bare">{children}</span>
  const item = board.on && boardItemByNumber(board, Number(name))
  if (!item) return children
  const status = t(boardStatusKey(board, item))
  return (
    <a
      {...lead}
      {...activateProps(() => openItem(item.number))}
      ref={syncSpawnMount}
      className="board-ref"
      data-tip={item.title}
      data-tip-more={item.closed ? status : `${boardStageName(board, item.stageId)} · ${status}`}
    >
      {children}
    </a>
  )
}

function TopicRef({ refs: { board, openTopic }, name, lead, children }: RefProps) {
  const t = useT()
  const topic = board?.on && board.topics.find((one) => one.name === name)
  if (!topic) return children
  return (
    <a
      {...lead}
      {...activateProps(() => openTopic(topic.id))}
      ref={syncSpawnMount}
      className="board-ref"
      data-tip={`${t('board.filter.topic')} · ${boardDoneWords(t, boardTopicCount(board, topic.id))}`}
    >
      {children}
    </a>
  )
}

export function BoardRefLink({ item, topic, lead, children }: { item: string | undefined; topic: string | undefined; lead: LeadAttrs; children: ReactNode }) {
  const refs = useContext(BoardRefContext)!
  const Ref = topic === undefined ? ItemRef : TopicRef
  return (
    <Ref refs={refs} name={topic ?? item!} lead={lead}>
      {children}
    </Ref>
  )
}
