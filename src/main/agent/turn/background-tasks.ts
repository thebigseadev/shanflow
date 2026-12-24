// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TaskEndStatus } from '@shared/protocol'
import type { SdkMessage } from '../messages'
import type { StartTurnParams } from '../types'
import { asTaskFrame, isTerminalTaskStatus } from './sdk-frames'

export class BackgroundTaskTracker {
  private readonly live = new Set<string>()
  private readonly planWorkIds = new Set<string>()
  private readonly monitorCalls = new Set<string>()

  public observe(msg: SdkMessage): void {
    if (msg.type === 'assistant') this.noteMonitors(msg)
    const frame = asTaskFrame(msg)
    switch (frame?.subtype) {
      case 'background_tasks_changed':
        for (const t of frame.tasks) this.add(t.task_id, t.task_type)
        return
      case 'task_started':
        this.add(frame.task_id, frame.task_type)
        if (frame.tool_use_id !== undefined && this.monitorCalls.delete(frame.tool_use_id)) this.planWorkIds.add(frame.task_id)
        return
      case 'task_updated':
        if (isTerminalTaskStatus(frame.patch?.status)) this.live.delete(frame.task_id)
        return
      case 'task_notification':
        this.live.delete(frame.task_id)
        return
    }
  }

  public ids(): string[] {
    return [...this.live]
  }

  public planWork(): string[] {
    return [...this.live].filter((id) => this.planWorkIds.has(id))
  }

  private noteMonitors(msg: SdkMessage): void {
    for (const b of msg.message?.content ?? []) if (b.type === 'tool_use' && b.name === 'Monitor' && b.id) this.monitorCalls.add(b.id)
  }

  private add(taskId: string, type: string | undefined): void {
    this.live.add(taskId)
    if (type === 'local_agent' || type === 'local_workflow') this.planWorkIds.add(taskId)
  }

  public get size(): number {
    return this.live.size
  }

  public settle(emit: StartTurnParams['emit'], sessionId: string, endTime: number, status: TaskEndStatus = 'failed'): void {
    for (const taskId of this.live) emit({ type: 'task.updated', sessionId, taskId, patch: { status, endTime } })
    this.live.clear()
  }
}

export interface StopTaskHandle {
  stopTask?(taskId: string): Promise<void>
}

export async function stopBackgroundTasks(
  handle: StopTaskHandle | undefined,
  ids: string[],
  log: { info(msg: string): void; warn(msg: string): void }
): Promise<number> {
  if (!ids.length) return 0
  if (!handle?.stopTask) {
    log.info(`stopTask absent (older binary) — ${ids.length} background task(s) left running`)
    return 0
  }
  await Promise.all(
    ids.map(async (id) => {
      try {
        await handle.stopTask?.(id)
      } catch (e) {
        log.warn(`stopTask(${id.slice(0, 8)}) rejected (already finished?): ${e instanceof Error ? e.message : String(e)}`)
      }
    })
  )
  log.info(`Stop → stopTask issued for ${ids.length} background task(s)`)
  return ids.length
}
