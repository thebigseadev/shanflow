// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SdkMessage } from '../messages'
import type { StartTurnParams } from '../types'
import {
  isTaskType,
  type TaskType,
  type TaskPatch,
  type TaskUsage,
  type WakeTask,
  type WorkflowAgentProgress
} from '@shared/protocol'
import { logger } from '../../platform/logger'
import { claudeFailure, wakeTask } from '../../transcript'
import { distillBashGloss } from './bash-gloss'
import { CompactionTotals } from './compaction-totals'
import { mapWorkflowAgents, workflowShape } from './workflow-agents'
import {
  asTaskFrame,
  isTerminalTaskStatus,
  type TaskFrameMsg,
  type TaskStartedMsg,
  type TaskUpdatedMsg,
  type TaskProgressMsg,
  type TaskNotificationMsg
} from './sdk-frames'

const log = logger('agent/task-type')

interface SpawnCall {
  command: string | undefined
  parentToolUseId: string | undefined
}

interface TaskRecord {
  readonly id: string
  startedAt?: number
  isAgent: boolean
  background?: boolean
  wakesSession: boolean
  model?: string
  shape?: { phases: number; agents: number }
  readonly totals: CompactionTotals
}

const HARNESS_NOTE = /^\[harness: [^\n]*\]\s*/

const notificationSummary = (m: TaskNotificationMsg): string => m.summary.replace(HARNESS_NOTE, '')

const warnedTaskTypes = new Set<string>()

export function resolveTaskType(raw: string | undefined): TaskType | undefined {
  if (raw === undefined || isTaskType(raw)) return raw
  if (!warnedTaskTypes.has(raw)) {
    warnedTaskTypes.add(raw)
    log.error(`unknown SDK task_type "${raw}" — rendering as generic sub-agent; widen TaskType`)
  }
  return undefined
}

function mapTaskUsage(u: { total_tokens: number; tool_uses: number; duration_ms: number }): TaskUsage {
  return { totalTokens: u.total_tokens, toolUses: u.tool_uses, durationMs: u.duration_ms }
}

function mapTaskPatch(p: TaskUpdatedMsg['patch']): TaskPatch {
  const patch: TaskPatch = {}
  if (p.status !== undefined) patch.status = p.status === 'killed' ? 'stopped' : p.status
  if (p.description !== undefined) patch.description = p.description
  if (p.end_time !== undefined) patch.endTime = p.end_time
  if (p.total_paused_ms !== undefined) patch.totalPausedMs = p.total_paused_ms
  if (p.error !== undefined) patch.error = p.error
  if (p.is_backgrounded !== undefined) patch.isBackgrounded = p.is_backgrounded
  return patch
}

function stageTotals(task: TaskRecord, agents: WorkflowAgentProgress[] | undefined): WorkflowAgentProgress[] | undefined {
  return agents?.map((a) =>
    a.agentId === undefined || a.tokens === undefined ? a : { ...a, tokens: task.totals.total(a.agentId, a.tokens) }
  )
}

function usageTotal(task: TaskRecord | undefined, usage: TaskUsage): TaskUsage {
  if (!task) return usage
  if (task.isAgent) return { ...usage, totalTokens: task.totals.total(task.id, usage.totalTokens) }
  const dropped = task.totals.droppedSum()
  return dropped ? { ...usage, totalTokens: usage.totalTokens + dropped } : usage
}

export class TaskEventMapper {
  private readonly tasks = new Map<string, TaskRecord>()
  private readonly taskIdByToolUse = new Map<string, string>()
  private readonly spawnByToolUse = new Map<string, SpawnCall>()

  public constructor(
    private readonly emit: StartTurnParams['emit'],
    private readonly sessionId: string,
    private readonly droppedFor: (agentId: string) => number = () => 0,
    private readonly onWake: (wake: WakeTask) => void = () => {}
  ) {}

  public routeSystem(msg: SdkMessage, live: boolean): boolean {
    const frame = asTaskFrame(msg)
    if (!frame) return false
    if (frame.subtype === 'task_notification') this.settleNotification(frame, live)
    else if (live || this.outlivesStop(frame)) this.emitFrame(frame)
    return true
  }

  private outlivesStop(frame: Exclude<TaskFrameMsg, TaskNotificationMsg>): boolean {
    switch (frame.subtype) {
      case 'background_tasks_changed':
        return true
      case 'task_started':
        return this.tasks.get(frame.task_id)?.background === true
      case 'task_updated':
        return isTerminalTaskStatus(frame.patch?.status)
      case 'task_progress':
        return false
    }
  }

  public emitSubAgentText(parentId: string, text: string, error: string | undefined): void {
    const failure = error === undefined ? {} : { failure: claudeFailure(text) }
    this.emit({ type: 'subagent.text', sessionId: this.sessionId, parentId, text, ...failure })
  }

  public observeSubAgentModel(parentToolUseId: string, model: string, agentId?: string): void {
    const taskId = (agentId !== undefined && this.tasks.has(agentId) ? agentId : undefined) ?? this.taskIdByToolUse.get(parentToolUseId)
    if (taskId) this.recordOf(taskId).model = model
  }

  public observeToolUse(
    toolUseId: string,
    input: Record<string, unknown> | undefined,
    parentToolUseId?: string
  ): void {
    const command = typeof input?.command === 'string' ? input.command : undefined
    if (command !== undefined || parentToolUseId !== undefined)
      this.spawnByToolUse.set(toolUseId, { command, parentToolUseId })
  }

  public onToolResult(toolUseId: string, toolUseResult: unknown, own: boolean): void {
    this.spawnByToolUse.delete(toolUseId)
    const moved = toolUseResult as { backgroundTaskId?: string; backgroundedToDeliverMessage?: boolean } | undefined
    if (!own || moved?.backgroundedToDeliverMessage !== true || !moved.backgroundTaskId) return
    this.emit({ type: 'task.updated', sessionId: this.sessionId, taskId: moved.backgroundTaskId, patch: { movedBySteer: true } })
  }

  private recordOf(taskId: string): TaskRecord {
    let task = this.tasks.get(taskId)
    if (!task) {
      task = { id: taskId, isAgent: false, wakesSession: true, totals: new CompactionTotals(this.droppedFor) }
      this.tasks.set(taskId, task)
    }
    return task
  }

  private emitFrame(frame: Exclude<TaskFrameMsg, TaskNotificationMsg>): void {
    switch (frame.subtype) {
      case 'task_started':
        return this.emitStarted(frame)
      case 'task_updated':
        return this.emit({ type: 'task.updated', sessionId: this.sessionId, taskId: frame.task_id, patch: mapTaskPatch(frame.patch) })
      case 'task_progress':
        return this.emitProgress(frame)
      case 'background_tasks_changed':
        for (const t of frame.tasks) {
          this.recordOf(t.task_id).background = true
          this.emit({ type: 'task.updated', sessionId: this.sessionId, taskId: t.task_id, patch: { isBackgrounded: true } })
        }
        return
    }
  }

  private emitStarted(m: TaskStartedMsg): void {
    const taskType = resolveTaskType(m.task_type)
    this.recordSpawn(m)
    const spawn = this.takeSpawn(m)
    const command = taskType === 'local_bash' ? spawn?.command : undefined
    const commandGloss = command !== undefined ? distillBashGloss(command) : undefined
    const parentToolUseId = spawn?.parentToolUseId
    this.emit({
      type: 'task.started',
      sessionId: this.sessionId,
      taskId: m.task_id,
      description: m.description,
      ...(m.tool_use_id !== undefined ? { toolUseId: m.tool_use_id } : {}),
      ...(m.subagent_type !== undefined ? { subagentType: m.subagent_type } : {}),
      ...(taskType !== undefined ? { taskType } : {}),
      ...(m.workflow_name !== undefined ? { workflowName: m.workflow_name } : {}),
      ...(m.prompt !== undefined ? { prompt: m.prompt } : {}),
      ...(m.skip_transcript !== undefined ? { skipTranscript: m.skip_transcript } : {}),
      ...(command !== undefined ? { command } : {}),
      ...(commandGloss !== undefined ? { commandGloss } : {}),
      ...(parentToolUseId !== undefined ? { parentToolUseId } : {}),
      ...(m.owned_by_subagent === true ? { ownedBySubagent: true } : {})
    })
  }

  private recordSpawn(m: TaskStartedMsg): void {
    const task = this.recordOf(m.task_id)
    task.startedAt = Date.now()
    if (m.task_type === 'local_agent') task.isAgent = true
    if (m.owned_by_subagent === true || m.skip_transcript === true) task.wakesSession = false
    if (m.tool_use_id !== undefined) this.taskIdByToolUse.set(m.tool_use_id, m.task_id)
  }

  private takeSpawn(m: TaskStartedMsg): SpawnCall | undefined {
    if (m.tool_use_id === undefined) return undefined
    const spawn = this.spawnByToolUse.get(m.tool_use_id)
    this.spawnByToolUse.delete(m.tool_use_id)
    return spawn
  }

  private emitProgress(m: TaskProgressMsg): void {
    const task = this.recordOf(m.task_id)
    if (m.workflow_progress) task.shape = workflowShape(m.workflow_progress)
    const workflowAgents = stageTotals(task, mapWorkflowAgents(m.workflow_progress))
    this.emit({
      type: 'task.progress',
      sessionId: this.sessionId,
      taskId: m.task_id,
      description: m.description,
      usage: usageTotal(task, mapTaskUsage(m.usage)),
      ...(m.tool_use_id !== undefined ? { toolUseId: m.tool_use_id } : {}),
      ...(m.subagent_type !== undefined ? { subagentType: m.subagent_type } : {}),
      ...(m.last_tool_name !== undefined ? { lastToolName: m.last_tool_name } : {}),
      ...(m.summary !== undefined ? { summary: m.summary } : {}),
      ...(task.model !== undefined ? { model: task.model } : {}),
      ...(workflowAgents !== undefined ? { workflowAgents } : {})
    })
  }

  private settleNotification(m: TaskNotificationMsg, live: boolean): void {
    const wake = this.wakeFromNotification(m)
    if (wake) this.onWake(live ? wake : { ...wake, outputFile: m.output_file })
    if (!live) return
    this.emit({
      type: 'task.notification',
      sessionId: this.sessionId,
      taskId: m.task_id,
      status: m.status,
      outputFile: m.output_file,
      summary: notificationSummary(m),
      ...(m.tool_use_id !== undefined ? { toolUseId: m.tool_use_id } : {}),
      ...(m.usage !== undefined ? { usage: usageTotal(this.tasks.get(m.task_id), mapTaskUsage(m.usage)) } : {}),
      ...(m.skip_transcript !== undefined ? { skipTranscript: m.skip_transcript } : {})
    })
    this.tasks.delete(m.task_id)
    if (m.tool_use_id !== undefined) this.taskIdByToolUse.delete(m.tool_use_id)
  }

  private wakeFromNotification(m: TaskNotificationMsg): WakeTask | undefined {
    const task = this.tasks.get(m.task_id)
    if (task?.wakesSession === false) return undefined
    const startedAt = task?.startedAt
    return wakeTask({
      taskId: m.task_id,
      toolUseId: m.tool_use_id,
      status: m.status,
      summary: notificationSummary(m),
      durationMs: m.usage?.duration_ms ?? (startedAt !== undefined ? Date.now() - startedAt : undefined),
      ...task?.shape
    })
  }
}
