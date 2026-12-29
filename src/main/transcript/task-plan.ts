// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlanStep } from '@shared/protocol'
import { UPDATE_PLAN_TOOL } from '@shared/tool-kind'
import type { TranscriptFrame } from '../history/transcript-frame'
import { extractText } from '../tool-format'
import { isKeptCopy } from './compact-note-frame'
import { applyPlanUpdate } from './plan-update'
import { dedupeTranscriptFrames, pruneDeadBranches, transcriptFrames } from './read'
import { yieldToEventLoop } from './stream'

export type TaskMap = Map<string, PlanStep>

export interface TaskResult {
  value?: unknown
  text?: string | undefined
}

function taskStatus(s: unknown): PlanStep['status'] {
  return s === 'completed' ? 'done' : s === 'in_progress' ? 'in-progress' : 'pending'
}

export function toPlanSteps(input: Record<string, unknown> | undefined): PlanStep[] {
  let todos = input?.todos as unknown
  if (typeof todos === 'string') {
    try {
      todos = JSON.parse(todos)
    } catch {
      todos = []
    }
  }
  if (!Array.isArray(todos)) todos = []
  return (todos as Array<{ content?: unknown; activeForm?: unknown; status?: unknown }>).map((t, idx) => ({
    id: String(idx),
    text: String(t?.content ?? t?.activeForm ?? ''),
    status: taskStatus(t?.status)
  }))
}

function structured(result: TaskResult | undefined): Record<string, unknown> | undefined {
  if (result?.value && typeof result.value === 'object') return result.value as Record<string, unknown>
  if (result?.text) {
    try {
      const p = JSON.parse(result.text)
      if (p && typeof p === 'object') return p as Record<string, unknown>
    } catch {}
  }
  return undefined
}

function applyCreate(
  map: TaskMap,
  input: Record<string, unknown> | undefined,
  result: TaskResult | undefined
): boolean {
  const task = structured(result)?.task as Record<string, unknown> | undefined
  let id = task?.id != null ? String(task.id) : undefined
  let subject = typeof task?.subject === 'string' ? task.subject : undefined
  if (!id && result?.text) {
    const m = /^Task #(\S+) created\b.*?(?::\s*(.*))?$/.exec(result.text.trim())
    if (m) {
      id = m[1]
      subject = subject ?? (m[2]?.trim() || undefined)
    }
  }
  if (subject === undefined && typeof input?.subject === 'string') subject = input.subject
  if (!id) return false
  map.set(id, { id, text: subject ?? '', status: 'pending' })
  return true
}

function applyUpdate(map: TaskMap, input: Record<string, unknown> | undefined): boolean {
  const id = typeof input?.taskId === 'string' ? input.taskId : undefined
  if (!id) return false
  if (input?.status === 'deleted') return map.delete(id)
  const prev = map.get(id)
  const status = input?.status !== undefined ? taskStatus(input.status) : (prev?.status ?? 'pending')
  const text = typeof input?.subject === 'string' ? input.subject : (prev?.text ?? '')
  map.set(id, { id, text, status })
  return true
}

function applyList(map: TaskMap, result: TaskResult | undefined): boolean {
  const tasks = structured(result)?.tasks
  if (!Array.isArray(tasks)) return false
  map.clear()
  for (const t of tasks) {
    if (t?.id == null) continue
    const id = String(t.id)
    map.set(id, { id, text: String(t.subject ?? ''), status: taskStatus(t.status) })
  }
  return true
}

function applyGet(map: TaskMap, result: TaskResult | undefined): boolean {
  const task = structured(result)?.task as Record<string, unknown> | undefined
  if (!task || task.id == null) return false
  const id = String(task.id)
  map.set(id, { id, text: String(task.subject ?? ''), status: taskStatus(task.status) })
  return true
}

export function applyTaskEvent(
  map: TaskMap,
  toolName: string,
  input: Record<string, unknown> | undefined,
  result?: TaskResult
): boolean {
  switch (toolName) {
    case 'TaskCreate':
      return applyCreate(map, input, result)
    case 'TaskUpdate':
      return applyUpdate(map, input)
    case 'TaskList':
      return applyList(map, result)
    case 'TaskGet':
      return applyGet(map, result)
    default:
      return false
  }
}

export function taskMapToPlanSteps(map: TaskMap): PlanStep[] {
  return [...map.values()]
}

export interface PlanEffect {
  handled: boolean
  steps?: PlanStep[]
}

const NOT_PLAN: PlanEffect = { handled: false }
const SWALLOWED: PlanEffect = { handled: true }

const PLAN_TOOLS: ReadonlySet<string> = new Set([
  UPDATE_PLAN_TOOL,
  'TodoWrite',
  'TaskUpdate',
  'TaskCreate',
  'TaskList',
  'TaskGet'
])

export class TaskPlanAccumulator {
  private readonly pending = new Map<string, { name: string; input: Record<string, unknown> | undefined }>()

  public constructor(
    private readonly taskMap: TaskMap = new Map(),
    private planList: PlanStep[] | undefined = undefined
  ) {}

  public static isPlanTool(name: string): boolean {
    return PLAN_TOOLS.has(name)
  }

  public get list(): PlanStep[] | undefined {
    return this.planList
  }

  public onToolUse(name: string, id: string, input: Record<string, unknown> | undefined): PlanEffect {
    if (name === 'TodoWrite') return { handled: true, steps: toPlanSteps(input) }
    if (name === 'TaskUpdate') {
      if (!applyTaskEvent(this.taskMap, 'TaskUpdate', input)) return SWALLOWED
      return { handled: true, steps: taskMapToPlanSteps(this.taskMap) }
    }
    if (name === UPDATE_PLAN_TOOL || name === 'TaskCreate' || name === 'TaskList' || name === 'TaskGet') {
      this.pending.set(id, { name, input })
      return SWALLOWED
    }
    return NOT_PLAN
  }

  private onUpdatePlan(input: Record<string, unknown> | undefined): PlanEffect {
    const { steps } = applyPlanUpdate(this.planList, input ?? {})
    if (!steps) return SWALLOWED
    this.planList = steps
    return { handled: true, steps }
  }

  public onToolResult(toolUseId: string, toolUseResult: unknown, resultContent: unknown, isError = false): PlanEffect {
    const task = this.pending.get(toolUseId)
    if (!task) return NOT_PLAN
    this.pending.delete(toolUseId)
    const result = { value: toolUseResult, text: extractText(resultContent) }
    if (task.name === UPDATE_PLAN_TOOL)
      return isError || result.text.startsWith('Error') ? SWALLOWED : this.onUpdatePlan(task.input)
    if (!applyTaskEvent(this.taskMap, task.name, task.input, result)) return SWALLOWED
    return { handled: true, steps: taskMapToPlanSteps(this.taskMap) }
  }

  public clearPending(): void {
    this.pending.clear()
  }
}

function feedFrame(plan: TaskPlanAccumulator, frame: TranscriptFrame): void {
  const content = frame.message?.content
  if (!Array.isArray(content) || isKeptCopy(frame)) return
  for (const block of content) {
    if (frame.type === 'assistant' && block?.type === 'tool_use')
      plan.onToolUse(block.name ?? '', block.id ?? '', block.input)
    else if (frame.type === 'user' && block?.type === 'tool_result')
      plan.onToolResult(block.tool_use_id ?? '', frame.toolUseResult, block.content, block.is_error === true)
  }
}

export interface PlanSeed {
  taskMap: TaskMap
  list: PlanStep[] | undefined
}

const SEED_YIELD_FRAMES = 256

export async function seedPlanFromTranscript(raw: string, deadRoots: string[] = []): Promise<PlanSeed> {
  const taskMap: TaskMap = new Map()
  const plan = new TaskPlanAccumulator(taskMap)
  let n = 0
  const frames = deadRoots.length ? pruneDeadBranches(dedupeTranscriptFrames(raw), deadRoots) : transcriptFrames(raw)
  for (const frame of frames) {
    feedFrame(plan, frame)
    if (++n % SEED_YIELD_FRAMES === 0) await yieldToEventLoop()
  }
  return { taskMap, list: plan.list }
}

export const seedTaskMapFromTranscript = async (raw: string): Promise<TaskMap> => (await seedPlanFromTranscript(raw)).taskMap
