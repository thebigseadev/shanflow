// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, SupportedModel } from '@shared/protocol'
import { CROSS_AGENT_TOOL, START_WORKFLOW_TOOL } from '@shared/tool-kind'
import { agentEngine } from '../../../tasks/task-engine'
import { AgentEngineMark, AgentEngineWords } from '../../engines/AgentEngineMark'
import { useStore } from '../../../store'
import { modelShortLabel } from '../../lib/model-label'
import type { TaskKind } from '../../../tasks/task-kind'
import { taskSaid } from '../../../tasks/task-said'
import { taskEndState, type TaskEndState } from '../../../tasks/task-status'
import type { ActionItem } from '../units'
import type { SessionTask } from '../../../store'
import { formatDuration } from '../../lib/format'
import { Eye, OkTick, ToolMark, XMark } from '../../icons'
import { FactDot, Facts } from '../../lib/FactDot'
import type { MessageKey } from '@shared/i18n'
import { getT, useT } from '../../../i18n'

export function BgTaskCard({
  item,
  kind,
  progress,
  task,
  savedMs,
  onOpen
}: {
  item: ActionItem
  kind: TaskKind
  progress?: string | undefined
  task?: SessionTask | undefined
  savedMs?: number | undefined
  onOpen: () => void
}) {
  const t = useT()
  const { card } = item
  const monitor = kind === 'monitor'
  const name = card.subtitle || t('thread.subAgent')
  const state = cardState(item, task)
  const running = state === 'running'
  const models = useStore((s) => s.supportedModels)
  const species = ranOn(card, task, models) ?? speciesLabel(kind, task, card)
  const engine = agentEngine(task, card.tool, card.agentType)
  return (
    <button type="button" className={`bgtask ${state}`} disabled={state === 'refused'} onClick={onOpen}>
      <span className="badge">{monitor ? <Eye /> : <ToolMark kind="task" />}</span>
      <span className="what">
        <span className="hdr">
          <b>
            {engine && <AgentEngineWords engine={engine} />}
            {name}
            {engine && <AgentEngineMark engine={engine} />}
          </b>
          <FactDot />
          <span className="eyb">{species}</span>
        </span>
        <span className="st">
          <span className={running ? 'verb crest' : 'verb'}>
            <Facts text={running ? (progress ?? idleLine(monitor, task)) : endLine(state, monitor, task, savedMs)} />
          </span>
        </span>
      </span>
      {!running && (
        <span className="go">
          {state === 'done' && <OkTick />}
          {state === 'fail' && <XMark />}
          {STATE_WORD[state] && <span className="state">{t(STATE_WORD[state])}</span>}
        </span>
      )}
    </button>
  )
}

function ranOn(card: ActionCard, task: SessionTask | undefined, models: SupportedModel[]): string | undefined {
  if (card.tool !== CROSS_AGENT_TOOL || !task?.model) return undefined
  return modelShortLabel(task.model, models)
}

function speciesLabel(kind: TaskKind, task: SessionTask | undefined, card: ActionCard): string {
  const t = getT()
  switch (kind) {
    case 'monitor':
      return t('thread.bgCard.monitor')
    case 'command':
      return t('thread.bgCard.command')
    case 'remote':
      return t('thread.bgCard.remote')
    case 'workflow':
      return t('thread.bgCard.workflow')
    default:
      return t((task ? task.isBackgrounded : card.background) ? 'thread.bgCard.task' : 'thread.bgCard.subAgent')
  }
}

type CardState = 'running' | 'done' | 'fail' | 'stopped' | 'refused'

const STATE_WORD: Record<CardState, MessageKey | ''> = {
  running: '',
  done: 'thread.bgCard.done',
  fail: 'thread.bgCard.error',
  stopped: 'thread.bgCard.stopped',
  refused: ''
}

const END_STATE: Record<TaskEndState, CardState> = { live: 'running', done: 'done', failed: 'fail', stopped: 'stopped' }

function refusedStart({ card, output }: ActionItem): boolean {
  if (card.tool !== CROSS_AGENT_TOOL && card.tool !== START_WORKFLOW_TOOL) return false
  const reply = output.split('\n\nResult:\n').at(-1)!
  return reply !== '' && !/^Started /m.test(reply)
}

function cardState(item: ActionItem, task: SessionTask | undefined): CardState {
  const { status, resultLabel } = item.card
  if (task) return END_STATE[taskEndState(task)]
  if (status === 'error') return resultLabel === 'interrupted' ? 'stopped' : 'fail'
  if (status === 'running') return 'running'
  return refusedStart(item) ? 'refused' : 'done'
}

function endLine(state: CardState, monitor: boolean, task: SessionTask | undefined, savedMs: number | undefined): string {
  const t = getT()
  if (state === 'fail') return taskSaid(task?.summary || task?.error || t('thread.bgCard.failLine'))
  if (state === 'stopped') return t('thread.notice.stopped')
  if (state === 'refused') return t('thread.start.notStarted')
  const line = task?.summary || t(monitor ? 'thread.bgCard.watchEnded' : 'thread.bgCard.doneLine')
  const ms = task ? ranMs(task) : savedMs
  return ms && ms >= 1000 ? `${line} · ${formatDuration(ms)}` : line
}

function idleLine(monitor: boolean, task: SessionTask | undefined): string {
  if (monitor) return getT()('thread.bgCard.watching')
  return task?.isBackgrounded ? '' : getT()('thread.action.working')
}

function ranMs(task: SessionTask): number | undefined {
  const wall =
    task.endTime !== undefined && task.startedAt !== undefined
      ? task.endTime - task.startedAt - (task.totalPausedMs ?? 0)
      : undefined
  return task.usage?.durationMs ?? wall
}
