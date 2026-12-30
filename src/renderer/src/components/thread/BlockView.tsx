// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo } from 'react'
import { useStore } from '../../store'
import { type Block, type TurnMeta, assistantText, isRewound } from './blocks'
import { AssistBlock } from './AssistBlock'
import { renderItems } from './renderItems'
import { useThreadSession } from './thread-engine'
import { RewindMark } from './turn/RewindMark'
import { ReportTurn } from './turn/ReportTurn'
import { UserTurn } from './turn/UserTurn'
import { AnswerCard } from './gates/AnswerCard'
import { FolderNote, UnaskedNote } from './gates/UnaskedNote'
import { RepeatFold } from './turn/ScheduledFrame'
import { sameItems } from './units'
import type { NextReply } from './turn/next-step'
import { BoardReviewRow } from './board/BoardReviewRow'

type Props = {
  block: Block
  meta: TurnMeta
  latest: boolean
  streaming: boolean
  draining: boolean
  running: boolean
  folded: boolean
  followed: boolean
  reply?: NextReply | undefined
}

function sameBlock(a: Block, b: Block): boolean {
  if (a.kind === 'user') return b.kind === 'user' && a.item === b.item
  return b.kind === 'assist' && sameItems(a.items, b.items)
}

function sameProps(a: Props, b: Props): boolean {
  return (
    sameBlock(a.block, b.block) &&
    a.meta.at === b.meta.at &&
    a.meta.forkBefore === b.meta.forkBefore &&
    a.meta.lineFork === b.meta.lineFork &&
    a.meta.lineForkBefore === b.meta.lineForkBefore &&
    a.latest === b.latest &&
    a.streaming === b.streaming &&
    a.draining === b.draining &&
    a.running === b.running &&
    a.folded === b.folded &&
    a.followed === b.followed &&
    a.reply?.step === b.reply?.step &&
    a.reply?.label === b.reply?.label
  )
}

function PromptRow({ item, folded, reply }: Pick<Props, 'folded' | 'reply'> & { item: Extract<Block, { kind: 'user' }>['item'] }) {
  if (item.nest?.kind === 'report') return <ReportTurn item={item} />
  if (item.answer) return <AnswerCard {...item.answer} at={item.at} />
  if (item.board) return <BoardReviewRow id={item.id} note={item.board} images={item.images} />
  const turn = <UserTurn item={item} reply={reply} />
  return folded ? <RepeatFold item={item}>{turn}</RepeatFold> : turn
}

export const BlockView = memo(function BlockView({
  block,
  meta,
  latest,
  streaming,
  draining,
  running,
  folded,
  followed,
  reply
}: Props) {
  const sessionId = useThreadSession()
  if (isRewound(block))
    return (
      <>
        <RewindMark item={block.items[0]} />
        {renderItems(block.items.slice(1))}
      </>
    )
  if (block.kind === 'user') {
    const { commandsUnasked, folderNotAdded } = block.item
    return (
      <>
        <PromptRow item={block.item} folded={folded} reply={reply} />
        {commandsUnasked && <UnaskedNote mode={commandsUnasked} />}
        {folderNotAdded && <FolderNote />}
      </>
    )
  }
  const { items } = block
  return (
    <AssistBlock
      items={items}
      turnAt={meta.at}
      forkBefore={meta.forkBefore}
      lineFork={meta.lineFork}
      lineForkBefore={meta.lineForkBefore}
      streaming={streaming}
      draining={draining}
      latest={latest}
      followed={followed}
      onExplainSimply={
        running ? undefined : () => useStore.getState().explainSimply(sessionId, { id: items[0]!.id, text: assistantText(items) })
      }
    />
  )
}, sameProps)
