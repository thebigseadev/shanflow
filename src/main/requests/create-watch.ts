// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, AgentEvent, TaskEndStatus } from '@shared/protocol'
import { createsRequest, isConnectorCreate, requestLinks } from './created-links'

interface Call {
  sessionId: string
  since: number
  output: string
}

export interface CreateWatchDeps {
  caught(sessionId: string, urls: string[], since: number): void
  readOutput(path: string): Promise<string>
  now?: () => number
}

export const creates = (card: ActionCard): boolean =>
  card.kind === 'bash' ? createsRequest(card.detail ?? '') : isConnectorCreate(card.tool ?? '')

export class CreateWatch {
  private readonly calls = new Map<string, Call>()
  private readonly tasks = new Map<string, Call>()
  private readonly now: () => number

  public constructor(private readonly deps: CreateWatchDeps) {
    this.now = deps.now ?? Date.now
  }

  public tap(e: AgentEvent): void {
    switch (e.type) {
      case 'action.started':
        if (creates(e.action)) this.calls.set(`${e.sessionId}:${e.action.id}`, this.call(e.sessionId))
        return
      case 'output.delta': {
        const call = this.calls.get(`${e.sessionId}:${e.actionId}`)
        if (call) call.output = e.replace ? e.chunk : call.output + e.chunk
        return
      }
      case 'action.updated':
        return this.settleCall(`${e.sessionId}:${e.actionId}`, e.status)
      case 'task.started':
        if (createsRequest(e.command ?? '')) this.tasks.set(e.taskId, this.call(e.sessionId))
        return
      case 'task.notification':
        return this.settleTask(e.taskId, e.status, e.outputFile)
      case 'turn.started':
        for (const w of e.wake ?? []) this.settleTask(w.taskId, w.status, w.outputFile)
    }
  }

  private call(sessionId: string): Call {
    return { sessionId, since: this.now(), output: '' }
  }

  private settleCall(key: string, status: ActionCard['status']): void {
    const call = this.calls.get(key)
    if (!call || status === 'running') return
    this.calls.delete(key)
    if (status === 'done') this.report(call, call.output)
  }

  private settleTask(taskId: string, status: TaskEndStatus, outputFile: string | undefined): void {
    const task = this.tasks.get(taskId)
    if (!task) return
    this.tasks.delete(taskId)
    if (status !== 'completed' || !outputFile) return
    void this.deps.readOutput(outputFile).then(
      (text) => this.report(task, text),
      () => undefined
    )
  }

  private report(call: Call, output: string): void {
    const urls = requestLinks(output)
    if (urls.length) this.deps.caught(call.sessionId, urls, call.since)
  }
}
