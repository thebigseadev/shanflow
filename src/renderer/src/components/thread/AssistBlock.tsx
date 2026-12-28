// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useEffect, useRef, useState } from 'react'
import { useStore, type ThreadItem } from '../../store'
import { isNewConversation } from '../../thread/new-conversation'
import { assistantText, settleStaleThinking } from './blocks'
import { CoveredContext, DepartureContext, useHiddenThinking } from './hooks/useThinkingDeparture'
import { TurnFoot } from './turn/TurnFoot'
import { NextStepForm } from './turn/NextStepForm'
import { withoutWrapUp } from './turn/next-step'
import { CodeReviewCard } from './review/CodeReviewCard'
import { withoutCodeReview } from './review/code-reviews'
import { useTurnPlan } from '../plan/useTurnPlan'
import { renderItems } from './renderItems'
import { sameItems, type StretchEnd } from './units'
import { withoutUndrawn } from './undrawn'
import { isCompaction, isNoticeItem } from './NoticeRow'
import { foldPoints, waitsOnUser } from './answer-line'
import { useThreadSession } from './thread-engine'
import { sessionWaits, turnRunning } from '../../store/session-status'
import { withFoldLines } from './turn/TurnFold'
import { withTurnImages } from './turn/TurnImages'
import { TurnPicsContext, useTurnPics } from './actions/ToolPics'
import { useMagnify } from './hooks/useMagnify'
import { useThinkingPosture } from './prose/ThinkingEye'
import { ItemDrainContext, useRevealDrain } from './prose/reveal-drain'

function useSettleReveal(
  streaming: boolean | undefined,
  draining: boolean
): { show: boolean; fade: boolean } {
  const [phase, setPhase] = useState<'idle' | 'live' | 'hold' | 'fade'>(streaming ? 'live' : 'idle')
  if (streaming && phase !== 'live') setPhase('live')
  if (!streaming && phase === 'live') setPhase('hold')
  if (!streaming && phase === 'hold' && !draining) setPhase('fade')
  useEffect(() => {
    if (phase !== 'fade') return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setPhase('idle'))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [phase])
  return { show: phase === 'idle' || phase === 'fade', fade: phase === 'fade' }
}

function splitTrailing(
  items: ThreadItem[],
  isTail: (it: ThreadItem) => boolean
): { body: ThreadItem[]; trailing: ThreadItem[] } {
  let cut = items.length
  while (cut > 0 && isTail(items[cut - 1]!)) cut--
  if (cut === items.length) return { body: items, trailing: [] }
  return { body: items.slice(0, cut), trailing: items.slice(cut) }
}

function upToRevealing(items: ThreadItem[], revealing: ReadonlySet<string>): ThreadItem[] {
  const at = revealing.size ? items.findIndex((it) => revealing.has(it.id)) : -1
  return at < 0 ? items : items.slice(0, at + 1)
}

const isAfterTurn = (it: ThreadItem): boolean => it.role === 'nestRecord' || it.role === 'carried' || isCompaction(it) || isNewConversation(it)

const hasFoot = (rows: number, review: string | undefined): boolean => rows > 0 || !!review
const stretchEnd = (trailing: ThreadItem[]): StretchEnd => (trailing.length ? 'closed' : 'open')

export const AssistBlock = memo(function AssistBlock({
  items: rawItems,
  turnAt,
  forkBefore,
  lineFork,
  lineForkBefore,
  streaming,
  draining,
  latest,
  followed,
  onExplainSimply
}: {
  items: ThreadItem[]
  turnAt?: number | undefined
  forkBefore?: string | null | undefined
  lineFork?: string | undefined
  lineForkBefore?: string | null | undefined
  streaming?: boolean | undefined
  draining?: boolean | undefined
  latest?: boolean | undefined
  followed?: boolean | undefined
  onExplainSimply?: (() => void) | undefined
}) {
  const { items: unwrapped, next } = withoutWrapUp(useTurnPlan(rawItems, !!draining))
  const { items: blockItems, review } = withoutCodeReview(unwrapped)
  const { body: ownItems, trailing: records } = splitTrailing(blockItems, isAfterTurn)
  const allItems = withoutUndrawn(ownItems)
  const posture = useThinkingPosture()
  const claims = useStore((s) => s.thinkingClaims)
  const alone = useStore((s) => s.thinkingAlone)
  const opened = (it: ThreadItem): boolean => alone[it.id] === true
  const { items, departures, covered, tucked } = useHiddenThinking(
    settleStaleThinking(allItems, !!streaming),
    posture,
    claims,
    !!streaming
  )
  const anchorId = rawItems[0]!.id
  const sid = useThreadSession()
  const hasOpenCard = allItems.some(waitsOnUser)
  const waiting = useStore((s) => hasOpenCard && ((!!latest && turnRunning(s, sid)) || sessionWaits(s, sid)))
  const magnify = useMagnify('assistant', () => assistantText(items), () => anchorId)
  const foot = useSettleReveal(streaming, !!draining)
  const reveal = useRevealDrain()
  const pics = useTurnPics(items)

  const { body, trailing } = splitTrailing(items, isNoticeItem)
  const points = foot.show ? foldPoints(allItems, trailing, isNoticeItem, waiting) : []
  const [shut, setShut] = useState(0)
  const report = (seg: number, on: boolean): void => setShut((m) => (on ? m | (1 << seg) : m & ~(1 << seg)))
  const settled = streaming ? null : withFoldLines(renderItems(body, { end: stretchEnd(trailing), tucked, opened }), points, { anchorId, fading: foot.fade, report })
  const flow = withTurnImages(settled ?? renderItems(upToRevealing(items, reveal.ids), { streaming: true, end: 'live', tucked, opened }), items, !settled)
  const shutCls = [0, 1, 2, 3].filter((seg) => shut & (1 << seg)).map((seg) => ` shut-s${seg}`).join('')

  return (
    <div
      className={`turn assist${rawItems[0]!.role === 'wake' ? ' woken' : ''}${streaming ? ' streaming' : ''}${latest ? ' latest' : ''}${shutCls}`}
      data-item-ids={items.map((it) => it.id).join(' ')}
    >
      <div className="content" {...magnify}>
        {}
        <ItemDrainContext.Provider value={reveal.report}>
        <DepartureContext.Provider value={departures}>
          <CoveredContext.Provider value={covered}>
            <TurnPicsContext.Provider value={pics}>
            {flow}
            {!streaming && foot.show && hasFoot(body.length + ownItems.length - allItems.length, review) && (
              <>
                <CodeReviewCard reviewKey={review} hold={foot.fade} />
                <TurnFoot
                  items={items}
                  turnAt={turnAt}
                  anchorId={anchorId}
                  forkBefore={forkBefore}
                  hold={foot.fade}
                  onExplainSimply={onExplainSimply}
                />
                {next && <NextStepForm id={next.id} step={next.step} settled={!!followed} hold={foot.fade} />}
              </>
            )}
            {!streaming && trailing.length > 0 && renderItems(trailing)}
            {records.length > 0 && renderItems(records, { lineFork: streaming ? undefined : lineFork, lineForkBefore })}
            </TurnPicsContext.Provider>
          </CoveredContext.Provider>
        </DepartureContext.Provider>
        </ItemDrainContext.Provider>
      </div>
    </div>
  )
},
(prev, next) =>
  sameItems(prev.items, next.items) &&
  prev.turnAt === next.turnAt &&
  prev.forkBefore === next.forkBefore &&
  prev.lineFork === next.lineFork &&
  prev.lineForkBefore === next.lineForkBefore &&
  !!prev.streaming === !!next.streaming &&
  !!prev.draining === !!next.draining &&
  !!prev.latest === !!next.latest &&
  !!prev.followed === !!next.followed &&
  !!prev.onExplainSimply === !!next.onExplainSimply)
