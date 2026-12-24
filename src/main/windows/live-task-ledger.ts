// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, TaskPatch, TaskStatus } from '@shared/protocol'

type TaskStarted = Extract<AgentEvent, { type: 'task.started' }>
type WorkflowPlanEvent = Extract<AgentEvent, { type: 'workflow.plan' }>

const SETTLED: ReadonlySet<TaskStatus> = new Set(['completed', 'failed', 'stopped'])

export class LiveTaskLedger {
  private readonly starts = new Map<string, TaskStarted>()
  private readonly marks = new Map<string, TaskPatch>()
  private readonly plans = new Map<string, WorkflowPlanEvent>()

  public constructor(private readonly now: () => number = Date.now) {}

  public observe(e: AgentEvent): void {
    switch (e.type) {
      case 'workflow.plan':
        this.plans.set(e.toolUseId, e)
        return
      case 'task.started':
        this.starts.set(key(e.sessionId, e.taskId), { ...e, startedAt: e.startedAt ?? this.now() })
        return
      case 'task.updated':
        this.mark(key(e.sessionId, e.taskId), e.patch)
        if (e.patch.status !== undefined && SETTLED.has(e.patch.status)) this.forget(e.sessionId, e.taskId)
        return
      case 'task.notification':
        this.forget(e.sessionId, e.taskId)
        return
      case 'status':
        if (e.status !== 'running') this.dropUnstarted(e.sessionId)
        return
    }
  }

  public snapshot(): AgentEvent[] {
    return [...this.starts.values()].flatMap((start) => {
      const plan = start.toolUseId === undefined ? undefined : this.plans.get(start.toolUseId)
      const events: AgentEvent[] = plan ? [plan, start] : [start]
      const { sessionId, taskId } = start
      const patch = this.marks.get(key(sessionId, taskId))
      if (patch) events.push({ type: 'task.updated', sessionId, taskId, patch })
      return events
    })
  }

  public backgroundTasks(): { sessionId: string }[] {
    return [...this.starts].filter(([id]) => this.marks.get(id)?.isBackgrounded).map(([, start]) => start)
  }

  private mark(id: string, { isBackgrounded, movedBySteer }: TaskPatch): void {
    if (isBackgrounded === false) this.marks.delete(id)
    else if (isBackgrounded || movedBySteer)
      this.marks.set(id, { ...this.marks.get(id), ...(isBackgrounded && { isBackgrounded }), ...(movedBySteer && { movedBySteer }) })
  }

  private dropUnstarted(sessionId: string): void {
    for (const id of this.marks.keys()) if (id.startsWith(key(sessionId, '')) && !this.starts.has(id)) this.marks.delete(id)
  }

  private forget(sessionId: string, taskId: string): void {
    const k = key(sessionId, taskId)
    const toolUseId = this.starts.get(k)?.toolUseId
    if (toolUseId !== undefined) this.plans.delete(toolUseId)
    this.marks.delete(k)
    this.starts.delete(k)
  }
}

const key = (sessionId: string, taskId: string): string => `${sessionId}:${taskId}`
