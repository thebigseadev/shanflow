// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useMemo } from 'react'
import { useStore, type ThreadItem } from '../../store'
import { turnUnderWay } from '../../store/session-status'
import { useHeldItems } from '../../store/live-hold'
import { ThreadEngineContext, useSessionEngine } from './thread-engine'
import { Composer } from '../Composer'
import { blockKey, turnMeta } from './blocks'
import { BlockView } from './BlockView'
import { JumpLatest } from './JumpLatest'
import { HistoryNotices } from './HistoryNotices'
import { LiveCompactionDivider } from './turn/CompactionDivider'
import { useCompactionLine } from './hooks/useCompactionLine'
import { useThreadBlocks } from './hooks/useThreadBlocks'
import { useThreadScroll } from './hooks/useThreadScroll'
import { messageTarget, passageTarget } from './hooks/passage'
import { foldedRepeatIds } from './turn/ScheduledFrame'
import { WorkingIndicator } from './turn/WorkingIndicator'
import { PlanCard } from '../plan/PlanCard'
import { RevealDrainContext, useRevealDrain } from './prose/reveal-drain'
import { useThreadShown } from './prose/thread-shown'
import { ExpandDiagramContext } from './prose/diagramOpen'
import { diagramDoc, diagramName } from './prose/inlineDoc'
import { OpenImageContext } from './prose/MdImage'
import { threadImages } from '../lib/threadImages'
import { SteerFloat } from './turn/SteerFloat'
import { QueueTail } from './turn/QueueTail'
import { QuestionSeat, openAsyncQuestions } from './turn/QuestionSeat'
import { ExtensionAskCard } from './gates/ExtensionAskCard'
import { SessionFind } from './turn/SessionFind'
import { CompactBanner } from './turn/CompactBanner'
import { AccountWalls } from './banners/AccountWalls'
import { TurnSticky } from './turn/TurnSticky'
import { SHOW_TURN_STICKY } from './hooks/useStickyTurn'
import { lastSettling, nextReply } from './turn/next-step'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { TEST_IDS } from '../../testids'

const log = trace('thread')

const NO_ITEMS: ThreadItem[] = []

export function Thread({ sessionId }: { sessionId: string }) {
  const t = useT()
  const items = useHeldItems(
    sessionId,
    useStore((s) => s.threads[sessionId] ?? NO_ITEMS)
  )
  const engine = useSessionEngine(sessionId)
  const scope = useMemo(() => ({ sessionId, engine, openSteps: new Map<string, boolean>() }), [sessionId, engine])
  const running = useStore((s) => turnUnderWay(s, sessionId))
  const manualCompact = useStore((s) => !!s.runPhase[sessionId]?.awaitingCompact)
  const foldedRepeats = useMemo(() => foldedRepeatIds(items), [items])
  const send = useStore((s) => s.sends[sessionId])
  const openQuestions = useMemo(() => openAsyncQuestions(items), [items])
  const { draining, report } = useRevealDrain()
  const line = useCompactionLine(sessionId, items)
  const view = useThreadBlocks(sessionId, line.shown)
  const [scrollRef, colRef, scroll] = useThreadScroll(sessionId, items, running || draining, view)
  useThreadShown(sessionId)

  const pendingOpenAt = useStore((s) => s.pendingOpenAt)
  const glanceInline = useStore((s) => s.glanceInline)
  const expandDiagram = useCallback(
    (chart: string) => glanceInline(diagramName(chart), diagramDoc(chart)),
    [glanceInline]
  )
  const historyRead = useStore((s) => !!s.historyState[sessionId])
  useEffect(() => {
    if (!pendingOpenAt || pendingOpenAt.sessionId !== sessionId || !historyRead) return
    useStore.getState().clearPendingOpenAt()
    const target = passageTarget(items, pendingOpenAt)
    log('open-at-passage', { sessionId, anchor: pendingOpenAt.anchor, target })
    if (target) scroll.revealItem(target, { flash: true })
  }, [pendingOpenAt, historyRead, items, sessionId])
  const asideReveal = useStore((s) => s.asideReveal)
  useEffect(() => {
    if (!asideReveal || asideReveal.sessionId !== sessionId || !historyRead) return
    useStore.getState().clearAsideReveal()
    const target = messageTarget(items, asideReveal.message)
    if (target) scroll.revealItem(target, { flash: true })
  }, [asideReveal, historyRead, items, sessionId])
  useEffect(() => () => useStore.getState().clearAsideReveal(), [sessionId])

  const metas = turnMeta(view.blocks)
  const last = view.blocks.length - 1
  const settling = lastSettling(view.blocks)

  return (
    <ThreadEngineContext.Provider value={scope}>
      <RevealDrainContext.Provider value={report}>
        <ExpandDiagramContext.Provider value={expandDiagram}>
          <OpenImageContext.Provider value={threadImages}>
            <div
              className={`thread${scroll.atBottom ? '' : ' reading'}`}
              data-testid={TEST_IDS.thread}
              ref={scrollRef}
              onScroll={scroll.onScroll}
              data-region="thread"
              tabIndex={-1}
              onKeyDown={scroll.onKeyDown}
            >
              {SHOW_TURN_STICKY && (
                <TurnSticky
                  sticky={scroll.sticky}
                  show={scroll.sticky.stickyShow && !scroll.atBottom}
                  onJump={scroll.jumpToPrompt}
                />
              )}
              <SessionFind
                sessionId={sessionId}
                colRef={colRef}
                reveal={scroll.revealElement}
                showWhole={scroll.showWhole}
              />
              <div className="col" ref={colRef}>
                <div className="col-flow">
                  <HistoryNotices sessionId={sessionId} />
                  {view.start > 0 && (
                    <button className="load-earlier" onClick={scroll.loadEarlier}>
                      {t('thread.loadEarlier', { count: String(view.start) })}
                    </button>
                  )}
                  {view.blocks.map((b, i) => {
                    const latest = i === view.lastAssistIdx
                    return (
                      <BlockView
                        key={blockKey(b)}
                        block={b}
                        meta={metas[i]!}
                        latest={latest}
                        streaming={latest && i === last && running && !manualCompact}
                        draining={latest && draining}
                        running={running}
                        folded={foldedRepeats.has(blockKey(b))}
                        followed={i < settling}
                        reply={b.kind === 'user' ? nextReply(line.shown, b.item) : undefined}
                      />
                    )
                  })}
                  <WorkingIndicator sessionId={sessionId} draining={draining} />
                  {line.below && <LiveCompactionDivider />}
                  <PlanCard sessionId={sessionId} draining={draining} />
                  <QuestionSeat open={openQuestions} />
                  <ExtensionAskCard sessionId={sessionId} />
                </div>
                <SteerFloat sessionId={sessionId} />
                <QueueTail sessionId={sessionId} />
              </div>
              <JumpLatest
                key={sessionId}
                away={!scroll.atBottom}
                atEnd={scroll.atEnd}
                send={send}
                following={scroll.following}
                onJump={scroll.scrollToBottom}
                endKey
              />
            </div>
            <AccountWalls sessionId={sessionId} />
            <CompactBanner sessionId={sessionId} />
            <Composer />
          </OpenImageContext.Provider>
        </ExpandDiagramContext.Provider>
      </RevealDrainContext.Provider>
    </ThreadEngineContext.Provider>
  )
}
