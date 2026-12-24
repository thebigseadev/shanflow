// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentEvent } from '@shared/protocol'
import type { HistoryCache } from '../history-cache'
import { mediaDir } from '../ledger'
import type { AcpPayload, AcpStep, AcpStepUpdate } from './acp-step'
import type { AgyProfile } from './agy-profile'
import type { AcpNormalizer } from './normalize'
import type { AcpRecordStore } from './record'
import type { AcpCommands } from './run-commands'
import type { AcpSubAgents } from './run-subagents'
import type { AcpWorkflows } from './run-workflows'
import { AcpAccumulator, type AccumulatorOut, type SideUpdate } from './updates'
import type { ContentBlock, SessionUpdate, ToolCallFields } from './wire/types'

type Call = { toolCallId: string } & ToolCallFields

const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

export interface PipelineDeps {
  cid(): string
  nextIndex: number
  toolNames: AgyProfile['toolNames']
  normalizer: AcpNormalizer
  cache: HistoryCache
  record: AcpRecordStore
  saveDir(): string
  emit(e: AgentEvent): void
  side(update: SideUpdate): void
  commands: AcpCommands
  workflows?: AcpWorkflows | undefined
  subAgents?: AcpSubAgents | undefined
}

export class AcpPipeline {
  public readonly commands: AcpCommands
  private readonly acc: AcpAccumulator
  private readonly calls = new Map<string, AcpPayload>()
  private readonly answers = new Map<string, string>()

  public constructor(private readonly d: PipelineDeps) {
    this.commands = d.commands
    this.acc = new AcpAccumulator({
      cid: d.cid(),
      nextIndex: d.nextIndex,
      toolNames: d.toolNames,
      persist: (step: AcpStep) => d.record.step(d.cid(), step),
      storeImage: (block, toolCallId) => this.storeImage(block, toolCallId)
    })
  }

  public get nextIndex(): number {
    return this.acc.nextIndex
  }

  public accept(update: SessionUpdate): void {
    const call = update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update'
    if (call && this.agentCall(update.toolCallId)) return
    this.route(this.acc.accept(update))
  }

  public user(text: string): void {
    this.route(this.acc.user(text))
  }

  public system(text: string): void {
    this.route(this.acc.system(text))
  }

  public compaction(): void {
    this.route(this.acc.compaction())
  }

  public denied(call: Call): void {
    if (this.agentCall(call.toolCallId)) return
    this.route(this.acc.denied(call, 'Denied'))
  }

  public finish(how: 'done' | 'stopped' | 'canceled'): void {
    this.commands.close()
    this.d.workflows?.close(how)
    this.d.subAgents?.close(how)
    this.route(this.acc.finish(how))
  }

  public answered(toolCallId: string, text: string): void {
    this.route(this.acc.answered(toolCallId, text))
  }

  public cutShort(toolCallId: string, status: 'ERROR' | 'CANCELED'): void {
    this.route(this.acc.cutShort(toolCallId, status))
  }

  public get answerText(): string {
    return [...this.answers.values()].join('')
  }

  public get lastAnswer(): string | undefined {
    return [...this.answers.values()].at(-1)
  }

  public retried(): void {
    this.answers.clear()
  }

  public known(toolCallId: string): AcpPayload | undefined {
    return this.calls.get(toolCallId)
  }

  private route(out: AccumulatorOut[]): void {
    for (const o of out) {
      if (o.k === 'side') this.d.side(o.update)
      else this.step(o.update)
    }
  }

  private step(update: AcpStepUpdate): void {
    const hooked = update.acp ? { ...update, hookStepId: update.acp.toolCallId } : update
    if (update.acp) this.calls.set(update.acp.toolCallId, update.acp)
    if (update.type === 'TEXT_RESPONSE' && update.source === 'MODEL') {
      this.answers.set(update.id, update.text ?? (this.answers.get(update.id) ?? '') + (update.textDelta ?? ''))
    }
    const events = this.d.normalizer.step(hooked)
    this.d.cache.step(this.d.cid(), update)
    for (const e of events) this.d.emit(e)
    if (!update.acp) return
    const id = this.d.normalizer.itemIdOfHook(update.acp.toolCallId)
    if (id && update.tool?.name === 'run_command' && !update.tool.serverName) this.commands.call(update.acp, id)
    this.d.workflows?.call(update.acp, id)
    this.d.subAgents?.call(update.acp, id)
  }

  private agentCall(toolCallId: string): boolean {
    return !!this.d.workflows?.agentCall(toolCallId) || !!this.d.subAgents?.agentCall(toolCallId)
  }

  private storeImage(block: Extract<ContentBlock, { type: 'image' }>, toolCallId: string): string | undefined {
    const dir = mediaDir(this.d.saveDir(), this.d.cid())
    const path = join(dir, `acp-${toolCallId.replace(/[^a-zA-Z0-9_-]/g, '_')}.${IMAGE_EXT[block.mimeType] ?? 'png'}`)
    try {
      mkdirSync(dir, { recursive: true })
      writeFileSync(path, Buffer.from(block.data, 'base64'))
      return path
    } catch {
      return undefined
    }
  }
}
