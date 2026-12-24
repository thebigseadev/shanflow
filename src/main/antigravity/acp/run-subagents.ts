// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { agyModelId } from '@shared/antigravity'
import type { AgentEvent, HistoryItem, TaskEndStatus } from '@shared/protocol'
import { startedAgent, type AgySubAgents } from '../local/sub-agents'
import { completionEvents } from '../normalize-events'
import type { AcpPayload } from './acp-step'
import { AGY_SUB_AGENT_TOOL, subAgentItems, subAgentPrompt, subAgentRole } from './subagent-items'

const AGENT_CALL = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):/
const HEARTBEAT_MS = 30_000

export interface SubAgentsHost {
  readonly sessionId: string
  readonly turnId: string
  readonly cwd: string
  readonly agents: AgySubAgents | undefined
  readonly pollMs: number
  agyId(): string
  emit(e: AgentEvent): void
  linked(callId: string, answer: string): void
  cutShort(callId: string, status: 'ERROR' | 'CANCELED'): void
}

interface Open {
  callId: string
  itemId: string
  role: string
  startedAt: number
  agentId: string | undefined
  ran: boolean
  shown: Map<string, 'open' | 'settled'>
  answer: string
  toolUses: number
  lastTool: string | undefined
  model: string | undefined
  sentAt: number
}

const END: Record<'done' | 'stopped' | 'canceled', TaskEndStatus> = { done: 'completed', stopped: 'stopped', canceled: 'failed' }

export class AcpSubAgents {
  private readonly open = new Map<string, Open>()
  private readonly started = new Set<string>()
  private readonly agentIds = new Set<string>()
  private readonly inThread = new Set<string>()
  private timer: ReturnType<typeof setInterval> | undefined

  public constructor(private readonly h: SubAgentsHost) {}

  public call(acp: AcpPayload, itemId: string | undefined): void {
    if (acp.name !== AGY_SUB_AGENT_TOOL || acp.status !== 'completed' || !itemId || this.started.has(acp.toolCallId)) return
    this.started.add(acp.toolCallId)
    const now = Date.now()
    const a: Open = { callId: acp.toolCallId, itemId, role: subAgentRole(acp), startedAt: now, agentId: undefined, ran: false, shown: new Map(), answer: '', toolUses: 0, lastTool: undefined, model: undefined, sentAt: 0 }
    this.open.set(a.callId, a)
    const prompt = subAgentPrompt(acp)
    this.h.emit({ type: 'task.started', sessionId: this.h.sessionId, taskId: itemId, toolUseId: itemId, description: a.role, taskType: 'local_agent', stopsTurn: true, startedAt: now, ...(prompt ? { prompt } : {}) })
    this.poll(a)
    this.timer ??= setInterval(() => this.tick(), this.h.pollMs)
  }

  public agentCall(toolCallId: string): boolean {
    const agentId = AGENT_CALL.exec(toolCallId)?.[1]
    if (!agentId || this.inThread.has(toolCallId)) return false
    if (!this.agentIds.has(agentId)) for (const a of this.open.values()) this.link(a)
    if (this.agentIds.has(agentId)) return true
    this.inThread.add(toolCallId)
    return false
  }

  public close(how: 'done' | 'stopped' | 'canceled'): void {
    for (const a of [...this.open.values()]) this.settle(a, END[how])
  }

  public has(taskId: string): boolean {
    return [...this.open.values()].some((a) => a.itemId === taskId)
  }

  private tick(): void {
    for (const a of [...this.open.values()]) this.poll(a)
  }

  private poll(a: Open): void {
    this.link(a)
    const running = a.agentId !== undefined && !!this.h.agents?.running(a.agentId)
    if (a.ran && !running) return this.settle(a, 'completed')
    a.ran = running
    this.show(a, true)
  }

  private link(a: Open): void {
    if (a.agentId) return
    const answer = this.h.agents?.answerTo(this.h.agyId(), a.callId)
    a.agentId = answer && startedAgent(answer)
    if (!answer || !a.agentId) return
    this.agentIds.add(a.agentId)
    this.h.linked(a.callId, answer)
  }

  private settle(a: Open, status: TaskEndStatus): void {
    this.open.delete(a.callId)
    if (!this.open.size) this.stopTimer()
    this.link(a)
    this.show(a, false)
    if (a.agentId) this.h.agents?.forget(a.agentId)
    if (status !== 'completed') this.h.cutShort(a.callId, status === 'failed' ? 'ERROR' : 'CANCELED')
    const { sessionId } = this.h
    this.h.emit({ type: 'task.notification', sessionId, taskId: a.itemId, toolUseId: a.itemId, status, outputFile: '', summary: status === 'completed' ? a.answer : '', usage: this.usage(a) })
  }

  private show(a: Open, running: boolean): void {
    const steps = (a.agentId && this.h.agents?.steps(a.agentId)) || []
    const events = subAgentItems(steps, this.h.cwd, running).flatMap((item) => this.itemEvents(a, item))
    for (const e of events) this.h.emit(e)
    const model = a.agentId && this.h.agents?.ranOn(a.agentId)?.model
    const named = !!model && model !== a.model
    a.model = model || a.model
    if (!named && (!running || (!events.length && Date.now() - a.sentAt < HEARTBEAT_MS))) return
    a.sentAt = Date.now()
    const { sessionId } = this.h
    this.h.emit({ type: 'task.progress', sessionId, taskId: a.itemId, toolUseId: a.itemId, description: a.role, usage: this.usage(a), ...(a.lastTool !== undefined ? { lastToolName: a.lastTool } : {}), ...(a.model ? { model: agyModelId(a.model) } : {}) })
  }

  private itemEvents(a: Open, item: HistoryItem): AgentEvent[] {
    const { sessionId, turnId } = this.h
    const parentId = a.itemId
    const id = item.id ?? ''
    if (item.kind === 'action') return this.cardEvents(a, item)
    if (a.shown.has(id)) return []
    a.shown.set(id, 'settled')
    if (item.kind === 'thinking') return [{ type: 'thinking', sessionId, turnId, text: item.text, parentId, itemId: id }]
    if (item.kind !== 'assistant') return []
    a.answer = item.text
    return [{ type: 'subagent.text', sessionId, parentId, text: item.text }]
  }

  private cardEvents(a: Open, { card, output, diff }: Extract<HistoryItem, { kind: 'action' }>): AgentEvent[] {
    const { sessionId } = this.h
    const { id } = card
    const was = a.shown.get(id)
    if (was === 'settled') return []
    const events: AgentEvent[] = was ? [] : [{ type: 'action.started', sessionId, action: { ...card, status: 'running', parentId: a.itemId } }]
    if (!was) {
      a.toolUses++
      a.lastTool = card.tool
    }
    a.shown.set(id, card.status === 'running' ? 'open' : 'settled')
    if (card.status === 'running') return events
    return [...events, ...completionEvents(sessionId, id, { status: card.status, resultLabel: card.resultLabel, output, diff, images: card.images })]
  }

  private usage(a: Open): { totalTokens: number; toolUses: number; durationMs: number } {
    return { totalTokens: 0, toolUses: a.toolUses, durationMs: Date.now() - a.startedAt }
  }

  private stopTimer(): void {
    clearInterval(this.timer)
    this.timer = undefined
  }
}
