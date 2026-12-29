// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RefObject } from 'react'
import type { SessionTask } from '../../store/types'
import type { AgentStatus } from '../../tasks/roster-agents'
import type { TaskKind } from '../../tasks/task-kind'
import { taskEndState, taskIdleMs, taskStalled } from '../../tasks/task-status'
import { MarkdownText } from '../thread/MarkdownText'
import { formatDuration, formatStopwatch, tokensShort } from '../lib/format'
import { DoneTick, EqBars } from './bgGlyphs'
import { Facts } from '../lib/FactDot'
import { getT, useT } from '../../i18n'
import { NODE, withNodes } from '../../i18n/rich'

export type RunState = 'running' | 'stalled' | 'done' | 'failed' | 'stopped'

export function deriveRunState(
  t: SessionTask | undefined,
  cardStatus: AgentStatus | undefined,
  now: number
): RunState {
  if (!t) {
    if (cardStatus === 'run') return 'running'
    if (cardStatus === 'fail') return 'failed'
    return 'done'
  }
  const end = taskEndState(t)
  if (end === 'live') return taskStalled(t, now) ? 'stalled' : 'running'
  return end
}

function stateReading(runState: RunState, elapsedMs: number | undefined, idleMs: number | undefined): string {
  const t = getT()
  const took = formatDuration(elapsedMs)
  switch (runState) {
    case 'running': {
      const clock = formatStopwatch(elapsedMs)
      return clock ? t('schedules.bg.state.runningFor', { time: clock }) : t('schedules.run.running')
    }
    case 'stalled': {
      const idleMin = idleMs != null ? Math.floor(idleMs / 60_000) : undefined
      return idleMin ? t('schedules.bg.state.stalledIdle', { min: idleMin }) : t('schedules.bg.state.stalled')
    }
    case 'done':
      return took ? t('schedules.bg.state.doneIn', { time: took }) : t('common.done')
    case 'failed':
      return took ? t('schedules.bg.state.failedIn', { time: took }) : t('schedules.run.failed')
    case 'stopped':
      return took ? t('schedules.bg.state.stoppedIn', { time: took }) : t('schedules.run.stopped')
  }
}

export function BgTaskMeta({
  runState,
  elapsedMs,
  idleMs,
  model,
  effort,
  tokens
}: {
  runState: RunState
  elapsedMs: number | undefined
  idleMs: number | undefined
  model: string | undefined
  effort?: string | undefined
  tokens: number | undefined
}) {
  const t = useT()
  return (
    <div className="bt-meta">
      <span className={`bt-state${runState === 'failed' ? ' bad' : ''}`}>
        <span className="mk" aria-hidden="true">
          <StateMark runState={runState} />
        </span>
        <Facts text={stateReading(runState, elapsedMs, idleMs)} />
      </span>
      {model && <span>{model}</span>}
      {effort && <span>{t('schedules.bg.effort', { effort })}</span>}
      {tokens != null && tokens > 0 && <span>{t('schedules.bg.tokens', { count: tokens, n: tokensShort(tokens) })}</span>}
    </div>
  )
}

function StateMark({ runState }: { runState: RunState }) {
  switch (runState) {
    case 'running':
      return <EqBars />
    case 'stalled':
      return <span className="ring" />
    case 'done':
      return <DoneTick />
    case 'failed':
      return <CrossMark />
    case 'stopped':
      return <span className="sq" />
  }
}

const CrossMark = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <path d="M3 3l6 6M9 3L3 9" />
  </svg>
)

export const Chev = () => (
  <svg className="chev" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.5}>
    <path d="M3 1.5L7 5l-4 3.5" />
  </svg>
)

function resultFallback(kind: TaskKind): string {
  if (kind === 'command') return getT()('schedules.bg.noResult.command')
  if (kind === 'monitor') return getT()('schedules.bg.noResult.monitor')
  return getT()('schedules.bg.noResult.delegate')
}

function BgTaskStall({ liveTask, parked, now }: { liveTask: SessionTask; parked: boolean; now: number }) {
  const t = useT()
  const idleMs = taskIdleMs(liveTask, now) ?? 0
  const idleMin = Math.max(1, Math.floor(idleMs / 60_000))
  const idle = formatStopwatch(idleMs)
  return (
    <div className={`bt-stall${parked ? ' parked' : ''}`}>
      <div className="bt-stall-head">
        <span className="glyph" aria-hidden="true" />
        {t('schedules.bg.stall.head', { min: idleMin })}
      </div>
      <p>{t('schedules.bg.stall.body', { idle: idle ?? '' })}</p>
      <div className="bt-stall-meta">
        {!!liveTask.usage?.totalTokens && (
          <span className="m">{withNodes(t('schedules.bg.tokens', { count: liveTask.usage.totalTokens, n: NODE[0] }), <span className="num">{tokensShort(liveTask.usage.totalTokens)}</span>)}</span>
        )}
        <span className="m">{withNodes(t('schedules.bg.stall.toolCalls', { n: NODE[0] }), <span className="num">{liveTask.usage?.toolUses ?? 0}</span>)}</span>
        <span className="m">{withNodes(t('schedules.bg.stall.lastStep', { time: NODE[0] }), <span className="num">{idle}</span>)}</span>
        <span className="idle-tag">{t('schedules.bg.stall.idle')}</span>
      </div>
      {parked && (
        <span className="blocks-note">
          {t('schedules.bg.stall.parked')}
        </span>
      )}
    </div>
  )
}

export function BgTaskRunState({
  runState,
  liveTask,
  parked,
  result,
  kind,
  settledMs,
  now,
  resultOpen,
  onResultToggle,
  resultRef
}: {
  runState: RunState
  liveTask: SessionTask | undefined
  parked: boolean
  result: string | undefined
  kind: TaskKind
  settledMs: number | undefined
  now: number
  resultOpen: boolean | null
  onResultToggle: (open: boolean) => void
  resultRef: RefObject<HTMLElement | null>
}) {
  if (runState === 'running') {
    if (!liveTask?.summary) return null
    return (
      <div className="bt-live">
        <div className="bt-summary">
          <span className="mk" aria-hidden="true">
            <EqBars />
          </span>
          {liveTask.summary}
        </div>
      </div>
    )
  }
  if (runState === 'stalled') {
    if (!liveTask) return null
    return <BgTaskStall liveTask={liveTask} parked={parked} now={now} />
  }
  if (runState === 'done' && !result) return null
  return (
    <BgTaskResult
      runState={runState}
      liveTask={liveTask}
      result={result}
      kind={kind}
      settledMs={settledMs}
      resultOpen={resultOpen}
      onResultToggle={onResultToggle}
      resultRef={resultRef}
    />
  )
}

function BgTaskResult({
  runState,
  liveTask,
  result,
  kind,
  settledMs,
  resultOpen,
  onResultToggle,
  resultRef
}: {
  runState: RunState
  liveTask: SessionTask | undefined
  result: string | undefined
  kind: TaskKind
  settledMs: number | undefined
  resultOpen: boolean | null
  onResultToggle: (open: boolean) => void
  resultRef: RefObject<HTMLElement | null>
}) {
  const t = useT()
  if (runState === 'done' && result) {
    return (
      <div className="bt-response" ref={(el) => void (resultRef.current = el)}>
        <div className="bt-response-head">
          <span className="eyebrow">{t('schedules.bg.result.returned')}</span>
          {formatDuration(settledMs) && <span className="rmeta">{formatDuration(settledMs)}</span>}
        </div>
        <div className="bt-response-body agent-detail-body">
          <MarkdownText text={result} />
        </div>
      </div>
    )
  }
  const failed = runState === 'failed'
  const body = result ?? (failed ? (liveTask?.error ?? t('schedules.bg.result.failedBody')) : resultFallback(kind))
  return (
    <details
      className={`bt-result${failed ? ' failed' : ''}`}
      ref={(el) => void (resultRef.current = el)}
      open={resultOpen ?? failed}
      onToggle={(e) => onResultToggle(e.currentTarget.open)}
    >
      <summary>
        <Chev />
        <span className="eyebrow">
          {t(failed ? 'schedules.run.failed' : runState === 'stopped' ? 'schedules.run.stopped' : 'schedules.bg.result.returned')}
        </span>
        {formatDuration(settledMs) && <span className="rmeta">{formatDuration(settledMs)}</span>}
      </summary>
      <div className="bt-result-body agent-detail-body">
        <MarkdownText text={body} />
      </div>
    </details>
  )
}
