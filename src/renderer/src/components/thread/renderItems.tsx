// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { cloneElement, memo, type ReactElement } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type SessionTask, type ThreadItem } from '../../store'
import { ActionRow } from './actions/ActionRow'
import { ThinkingRow } from './prose/ThinkingRow'
import { GroupedActions, EditRollup } from './actions/ActionFolds'
import { WIDE_PHRASE, progressPhrase, toolDoing } from '../lib/actionVerb'
import { PlanFoldRow } from '../plan/PlanFoldRow'
import { PlanDecision } from './gates/PlanApproval'
import { Permission } from './gates/Permission'
import { Elicitation } from './gates/Elicitation'
import { Denial } from './gates/Denial'
import { SentRow, SendReceipt, BlockedCard } from './gates/Messaging'
import { Disambiguation } from './gates/SessionPick'
import type { SubAgentMeta } from '@shared/protocol'
import { isBoardTool, isSessionMapTool, isSessionSend, isSessionStart } from '@shared/tool-kind'
import { SendConfirm } from './gates/SendConfirm'
import { StartCard } from './gates/StartCard'
import { StartRecords } from './gates/StartRecords'
import { ScheduleGateCard } from './gates/ScheduleGateCard'
import { NestRecordRow } from './gates/NestRecordRow'
import { SysNote } from './SysNote'
import { SeamLine } from './actions/SeamLine'
import { RewindMark } from './turn/RewindMark'
import { CarriedLine } from './turn/CarriedLine'
import { QuestionPrompt } from './gates/QuestionPrompt'
import { AskedRow } from './gates/QuestionRecords'
import { Warn, ChevronRight, ToolGlyph } from '../icons'
import { badgeClass, taskKind } from '../../tasks/task-kind'
import { isRunCard } from '../../tasks/task-transcript'
import { isTaskLive } from '../../tasks/task-status'
import { findTask, planFor } from '../../tasks/task-fold'
import { assertNever } from '../lib/assertNever'
import { COMPACTING } from './hooks/useCompactionLine'
import { useCoveredBySwap } from './hooks/useThinkingDeparture'
import { BgTaskCard } from './actions/BgTaskCard'
import { WakeRows } from './actions/WakeRow'
import { WorkflowCard } from '../agents/WorkflowCard'
import { runGate } from '../../tasks/gate'
import { workflowLaunchError } from '../../tasks/workflow-anchor'
import { type ActionItem, type StretchEnd, type ThinkingTest, coalesceThinking, toUnits, topLevel } from './units'
import { seamForAction } from './actions/seam'
import { MarkdownText } from './MarkdownText'
import { NoticeRow } from './NoticeRow'
import { CompactionDivider, LiveCompactionDivider } from './turn/CompactionDivider'
import { useThreadSession } from './thread-engine'
import { CodeReviewUpdate } from './review/CodeReviewUpdate'
import { isReviewUpdate } from './review/code-reviews'
import { useT } from '../../i18n'
import { BoardToolRow } from './board/BoardToolRow'
import { BoardRefs } from './board/BoardRefs'
import { MapToolRow } from './session-map/MapToolRow'

type SilentItem = Extract<ThreadItem, { role: 'user' | 'note' | 'scope' | 'rewound' | 'wake' | 'nestRecord' | 'carried' }>
const SILENT_ROLES: ReadonlySet<ThreadItem['role']> = new Set(['user', 'note', 'scope', 'rewound', 'wake', 'nestRecord', 'carried'])
const isSilent = (it: ThreadItem): it is SilentItem => SILENT_ROLES.has(it.role)

function actionRow(item: ActionItem): ReactElement {
  if (isReviewUpdate(item)) return <CodeReviewUpdate item={item} />
  if (isSessionStart(item.card.tool)) return <StartRecords item={item} />
  if (isBoardTool(item.card.tool)) return <BoardToolRow item={item} />
  if (isSessionMapTool(item.card.tool)) return <MapToolRow item={item} />
  return isSessionSend(item.card.tool) ? <SendReceipt item={item} /> : <ActionRow item={item} />
}

function CompactionLine({ item, forkBefore }: { item: Extract<ThreadItem, { role: 'assistant' }>; forkBefore: string | null | undefined }) {
  if (item === COMPACTING) return <LiveCompactionDivider />
  return <CompactionDivider compact={item.compact} text={item.text} forkBefore={forkBefore} />
}

const AssistItem = memo(function AssistItem({
  item,
  streaming,
  grouped,
  forkBefore
}: {
  item: ThreadItem
  grouped?: boolean | undefined
  streaming?: boolean | undefined
  forkBefore?: string | null | undefined
}) {
  const covered = useCoveredBySwap(item.id)
  const sessionId = useThreadSession()
  if (isSilent(item)) return null
  switch (item.role) {
    case 'assistant':
      return item.compact ? (
        <CompactionLine item={item} forkBefore={forkBefore} />
      ) : (
        <BoardRefs sessionId={sessionId}>
          <MarkdownText text={item.text} streaming={streaming} hold={covered} revealKey={item.id} />
        </BoardRefs>
      )
    case 'notice':
      return <NoticeRow id={item.id} notice={item.notice} />
    case 'plan':
      return <PlanFoldRow steps={item.steps} />
    case 'planRecord':
      return <PlanDecision item={item} />
    case 'thinking':
      return <ThinkingRow item={item} grouped={grouped} />
    case 'action':
      return actionRow(item)
    case 'sent':
      return <SentRow item={item} />
    case 'disambiguate':
      return <Disambiguation item={item} />
    case 'confirm':
      return <SendConfirm item={item} />
    case 'startGate':
      return <StartCard item={item} />
    case 'scheduleGate':
      return <ScheduleGateCard item={item} />
    case 'blocked':
      return <BlockedCard item={item} />
    case 'question':
      return item.async ? <AskedRow item={item} /> : <QuestionPrompt item={item} />
    case 'permission':
      return <Permission item={item} />
    case 'elicitation':
      return <Elicitation item={item} />
    case 'denial':
      return <Denial item={item} />
    default:
      return assertNever(item)
  }
})

function renderSpecial(it: ThreadItem): ReactElement | null {
  if (it.role === 'note') return <SysNote item={it} />
  if (it.role === 'scope') return <SeamLine word={it.label} />
  if (it.role === 'rewound') return <RewindMark item={it} />
  if (it.role === 'nestRecord') return <NestRecordRow item={it} />
  if (it.role === 'carried') return <CarriedLine item={it} />
  if (it.role === 'action') {
    const seam = seamForAction(it)
    if (seam) return <SeamLine {...seam} />
  }
  return null
}

export function renderItems(
  items: ThreadItem[],
  {
    onDrillIn,
    streaming,
    lineFork,
    lineForkBefore,
    end,
    tucked,
    opened
  }: {
    onDrillIn?: ((taskId: string) => void) | undefined
    streaming?: boolean | undefined
    end?: StretchEnd | undefined
    tucked?: ThinkingTest | undefined
    opened?: ThinkingTest | undefined
    lineFork?: string | undefined
    lineForkBefore?: string | null | undefined
  } = {}
) {
  const units = toUnits(topLevel(coalesceThinking(items)), end, tucked, opened)

  return units.map((u, j) => {
    if (u.kind === 'group')
      return <GroupedActions key={u.wake?.id ?? u.items[0]?.id ?? j} items={u.items} wake={u.wake} still={u.still} />
    if (u.kind === 'wake') return <WakeRows key={u.item.id} item={u.item} />
    if (u.kind === 'editRollup')
      return <EditRollup key={u.items[0]?.id ?? j} path={u.path} items={u.items} />
    const it = u.item
    const special = renderSpecial(it)
    if (special) return cloneElement(special, { key: it.id })
    if (it.role === 'action' && isRunCard(it.card))
      return onDrillIn ? (
        <NestedAgentRow key={it.id} item={it} onDrillIn={onDrillIn} />
      ) : (
        <ThreadTaskCard key={it.id} item={it} />
      )
    const fork = it.id === lineFork ? lineForkBefore : undefined
    return <AssistItem key={it.id} item={it} grouped={u.grouped} streaming={streaming && j === units.length - 1} forkBefore={fork} />
  })
}

function ThreadTaskCard({ item }: { item: ActionItem }) {
  const sessionId = useThreadSession()
  const tasks = useStore((s) => s.tasks[sessionId])
  const task = findTask(tasks, item.card.id)
  const plan = useStore((s) => planFor(s.workflowPlans[sessionId], item.card.id, task))
  const savedMs = useStore((s) => savedDuration(s.subAgentMeta[sessionId]?.[item.card.id]))
  const openAgent = useStore((s) => s.openAgent)
  const kind = taskKind(task, item.card.tool)
  const workflow = kind === 'workflow' && (plan !== undefined || task !== undefined)
  const live = isTaskLive(task) ? task : undefined
  const gate = useStore(useShallow((s) => (workflow && live ? runGate(s.threads[sessionId], tasks, live) : undefined)))
  const progress = useStore((s) => (!workflow && live ? liveLine(s.threads[sessionId], item.card.id, live) : undefined))
  if (workflow) {
    return (
      <WorkflowCard
        task={task}
        plan={plan}
        gate={gate}
        launchError={workflowLaunchError(item)}
        onOpen={() => openAgent(item.card.id)}
      />
    )
  }
  return <BgTaskCard item={item} kind={kind} progress={progress} task={task} savedMs={savedMs} onOpen={() => openAgent(item.card.id)} />
}

function savedDuration(meta: SubAgentMeta | undefined): number | undefined {
  return meta?.durationIsMessageSpan ? undefined : meta?.durationMs
}

function liveLine(items: ThreadItem[] | undefined, toolUseId: string, task: SessionTask): string | undefined {
  if (task.summary) return task.summary
  for (let i = (items?.length ?? 0) - 1; i >= 0; i--) {
    const it = items![i]!
    if (it.role === 'action' && it.card.parentId === toolUseId)
      return progressPhrase(it.card, WIDE_PHRASE)
  }
  return task.lastToolName ? `${toolDoing(task.lastToolName)}…` : undefined
}

function NestedAgentRow({
  item,
  onDrillIn
}: {
  item: ActionItem
  onDrillIn: (taskId: string) => void
}) {
  const t = useT()
  return (
    <button className="ad-nested" onClick={() => onDrillIn(item.card.id)}>
      <span className={`agent-badge sm ${badgeClass(item.card.agentType)}`}>
        <ToolGlyph kind="task" />
      </span>
      <span className="ad-nested-task">{item.card.subtitle || t('thread.subAgent')}</span>
      <ChevronRight className="ad-nested-chev" />
    </button>
  )
}
