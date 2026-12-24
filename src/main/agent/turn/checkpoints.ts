// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangeType, DiffLine } from '@shared/protocol'
import { pathInProject } from '../../platform/project-path'
import { logger } from '../../platform/logger'
import { diffFromToolUse } from '../../history/history-diff'
import { classifyUserFrame, isTaskNotification, type TranscriptFrame } from '../../transcript'
import type { TurnChangeFile, TurnChangePoint } from '../types'
import type { SdkMessage } from '../messages'

const tlog = logger('agent/turn')

const CHECKPOINTED_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])

export type { TurnChangeFile, TurnChangePoint }

interface UserFrame {
  uuid?: string
  isReplay?: boolean
  parent_tool_use_id?: string | null
  tool_use_result?: unknown
  message?: { content?: unknown }
}
interface ToolUseBlockLite {
  type?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
}
interface ToolResultBlockLite {
  type?: string
  tool_use_id?: string
  is_error?: boolean
}
interface EditToolResult {
  type?: string
  structuredPatch?: Array<{ oldStart?: number; newStart?: number; lines?: string[] }>
}

export function isPromptReplay(msg: UserFrame & { type?: string }): boolean {
  if (msg.type !== 'user' || msg.isReplay !== true || msg.parent_tool_use_id) return false
  const content = msg.message?.content
  if (typeof content === 'string') return true
  if (!Array.isArray(content)) return false
  return content.some((b) => (b as { type?: string }).type === 'text')
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((b): b is { type: string; text: string } => (b as { type?: string }).type === 'text')
    .map((b) => b.text)
    .join('\n')
}

function patchToHunks(patch: EditToolResult['structuredPatch']): DiffLine[] {
  const out: DiffLine[] = []
  for (const h of patch ?? []) {
    let oldNo = h.oldStart ?? 0
    let newNo = h.newStart ?? 0
    out.push({ type: 'hunk', text: `@@ -${oldNo} +${newNo} @@` })
    for (const line of h.lines ?? []) {
      const body = line.slice(1)
      if (line.startsWith('+')) out.push({ type: 'add', newNo: newNo++, text: body })
      else if (line.startsWith('-')) out.push({ type: 'del', oldNo: oldNo++, text: body })
      else out.push({ type: 'ctx', oldNo: oldNo++, newNo: newNo++, text: body })
    }
  }
  return out
}

type EditDiff = Pick<TurnChangeFile, 'additions' | 'deletions' | 'hunks'>
const HUNK_HEAD: DiffLine = { type: 'hunk', text: '@@' }

function editDiff(name: string, input: Record<string, unknown>, patch: EditToolResult['structuredPatch']): EditDiff {
  const diff = patch?.length ? undefined : diffFromToolUse(name, input)
  if (diff) return { additions: diff.additions, deletions: diff.deletions, hunks: [HUNK_HEAD, ...diff.hunks] }
  const hunks = patchToHunks(patch)
  const count = (type: DiffLine['type']): number => hunks.filter((l) => l.type === type).length
  return { additions: count('add'), deletions: count('del'), hunks }
}

export interface CheckpointDeps {
  sessionId: string
  cwd: string
  onPoint: (point: TurnChangePoint) => void
  onAnchor?: (checkpointUuid: string) => void
}

export class ChangePointTracker {
  private readonly pending = new Map<string, { name: string; input: Record<string, unknown> }>()
  private checkpointUuid: string | undefined
  private prompt = ''
  private wake: { uuid: string; prompt: string } | undefined
  private files = new Map<string, TurnChangeFile>()

  public constructor(private readonly deps: CheckpointDeps) {}

  public observe(msg: SdkMessage): void {
    try {
      this.route(msg)
    } catch (err) {
      const tag = this.deps.sessionId.slice(0, 8)
      tlog.warn(`[${tag}] change point capture failed on a ${msg.type} frame: ${(err as Error).message}`)
    }
  }

  private route(msg: SdkMessage): void {
    if (msg.type === 'user') this.onUser(msg as SdkMessage & UserFrame)
    if (msg.type === 'assistant') this.onAssistant(msg)
    if (msg.type === 'result') this.flush()
  }

  private onAssistant(msg: SdkMessage): void {
    for (const block of msg.message?.content ?? []) {
      const b = block as ToolUseBlockLite
      if (b.type !== 'tool_use' || !b.id || !b.name || !CHECKPOINTED_TOOLS.has(b.name)) continue
      this.pending.set(b.id, { name: b.name, input: b.input ?? {} })
    }
  }

  private onUser(msg: SdkMessage & UserFrame): void {
    if (isPromptReplay(msg)) {
      const text = textOf(msg.message?.content).trim()
      if (isTaskNotification(text)) this.wake ??= msg.uuid ? { uuid: msg.uuid, prompt: text } : undefined
      else {
        if (!this.checkpointUuid && msg.uuid) this.checkpointUuid = msg.uuid
        if (!this.prompt && classifyUserFrame(msg as unknown as TranscriptFrame)?.kind !== 'approval') this.prompt = text
      }
      return
    }
    if (msg.isReplay) return
    const content = msg.message?.content
    if (!Array.isArray(content)) return
    for (const block of content) {
      const b = block as ToolResultBlockLite
      if (b.type !== 'tool_result' || !b.tool_use_id) continue
      const use = this.pending.get(b.tool_use_id)
      if (!use) continue
      this.pending.delete(b.tool_use_id)
      if (!b.is_error) this.recordEdit(use.name, use.input, msg.tool_use_result)
    }
  }

  private recordEdit(name: string, input: Record<string, unknown>, sidecar: unknown): void {
    const raw = input.file_path ?? input.notebook_path
    if (typeof raw !== 'string' || !raw) return
    const path = pathInProject(this.deps.cwd, raw)
    const r = (sidecar ?? {}) as EditToolResult
    const { additions, deletions, hunks } = editDiff(name, input, r.structuredPatch)
    const created = name === 'Write' && r.type === 'create'
    const prev = this.files.get(path)
    if (prev) {
      prev.additions += additions
      prev.deletions += deletions
      prev.hunks.push(...hunks)
    } else {
      this.files.set(path, { path, changeType: created ? 'A' : 'M', additions, deletions, hunks })
    }
  }

  public flushAborted(): void {
    this.pending.clear()
    this.flush()
  }

  private flush(): void {
    this.pending.clear()
    const files = [...this.files.values()]
    const point: TurnChangePoint = { checkpointUuid: this.checkpointUuid ?? this.wake?.uuid, prompt: this.prompt || (this.wake?.prompt ?? ''), files }
    this.checkpointUuid = undefined
    this.prompt = ''
    this.wake = undefined
    this.files = new Map()
    if (point.checkpointUuid) this.deps.onAnchor?.(point.checkpointUuid)
    if (files.length) this.deps.onPoint(point)
  }
}
