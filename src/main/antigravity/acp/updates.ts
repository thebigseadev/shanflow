// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { pathToFileURL } from 'node:url'
import type { AcpPayload, AcpStep, AcpStepUpdate } from './acp-step'
import type { AgyProfile } from './agy-profile'
import { failureOf, toolNameOf, toolRefOf } from './tool-map'
import type { ContentBlock, SessionUpdate, ToolCallFields, ToolContent, ToolStatus } from './wire/types'

type ImageBlock = Extract<ContentBlock, { type: 'image' }>
type Call = { toolCallId: string } & ToolCallFields
type Field = 'text' | 'thinking'

export type SideUpdate = Exclude<
  SessionUpdate,
  { sessionUpdate: 'user_message_chunk' | 'agent_message_chunk' | 'agent_thought_chunk' | 'tool_call' | 'tool_call_update' }
>

export type AccumulatorOut = { k: 'step'; update: AcpStepUpdate } | { k: 'side'; update: SideUpdate }

export interface AccumulatorOpts {
  cid: string
  nextIndex: number
  toolNames: AgyProfile['toolNames']
  persist: (step: AcpStep) => void
  storeImage?: ((block: ImageBlock, toolCallId: string) => string | undefined) | undefined
}

export const CLIP_CHARS = 100_000
const CLIPPED = '\n… (clipped)'

const clip = (text: string): string => (text.length > CLIP_CHARS ? `${text.slice(0, CLIP_CHARS)}${CLIPPED}` : text)

function clipRaw(raw: unknown): unknown {
  if (typeof raw === 'string') return clip(raw)
  const fields = typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? clip(v) : v]))
    : undefined
  const kept = fields ?? raw
  const text = kept === undefined ? '' : JSON.stringify(kept)
  return text.length > (fields ? 4 * CLIP_CHARS : CLIP_CHARS) ? clip(text) : kept
}

const STATUS: Record<ToolStatus, AcpStep['status']> = { pending: 'ACTIVE', in_progress: 'ACTIVE', completed: 'DONE', failed: 'ERROR' }
const isOpen = (s: AcpStep): boolean => s.status === 'ACTIVE'

interface Segment {
  step: AcpStep
  messageId: string | undefined
  text: string
  thinking: string
}

export class AcpAccumulator {
  private index: number
  private segment: Segment | undefined
  private readonly calls = new Map<string, AcpStep>()

  public constructor(private readonly opts: AccumulatorOpts) {
    this.index = opts.nextIndex
  }

  public get nextIndex(): number {
    return this.index
  }

  public accept(update: SessionUpdate): AccumulatorOut[] {
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        return this.chunk('text', update.content, update.messageId)
      case 'agent_thought_chunk':
        return this.chunk('thinking', update.content, update.messageId)
      case 'tool_call':
      case 'tool_call_update':
        return this.call(update)
      case 'user_message_chunk':
        return []
      default:
        return [{ k: 'side', update }]
    }
  }

  public user(text: string): AccumulatorOut[] {
    return this.synthetic('TEXT_RESPONSE', 'USER', text)
  }

  public system(text: string): AccumulatorOut[] {
    return this.synthetic('TEXT_RESPONSE', 'SYSTEM', text)
  }

  public compaction(): AccumulatorOut[] {
    return this.synthetic('COMPACTION', 'SYSTEM')
  }

  public denied(call: Call, label: 'Denied' | 'Stopped'): AccumulatorOut[] {
    const prev = this.calls.get(call.toolCallId)
    if (prev && !isOpen(prev)) return []
    const out = prev ? [] : this.closeSegment('DONE')
    const step = prev ?? this.create(call)
    return [...out, this.settle(step, 'ERROR', label)]
  }

  public answered(toolCallId: string, text: string): AccumulatorOut[] {
    const prev = this.calls.get(toolCallId)
    if (!prev?.acp) return []
    const step: AcpStep = { ...prev, acp: { ...prev.acp, content: [{ type: 'content', content: { type: 'text', text: clip(text) } }] } }
    this.calls.set(toolCallId, step)
    this.opts.persist(step)
    return [{ k: 'step', update: step }]
  }

  public cutShort(toolCallId: string, status: 'ERROR' | 'CANCELED'): AccumulatorOut[] {
    const step = this.calls.get(toolCallId)
    return step ? [this.settle(step, status)] : []
  }

  public finish(how: 'done' | 'stopped' | 'canceled'): AccumulatorOut[] {
    const out = this.closeSegment(how === 'done' ? 'DONE' : 'CANCELED', how === 'stopped')
    for (const step of this.calls.values()) if (isOpen(step)) out.push(this.settle(step, 'CANCELED'))
    return out
  }

  private synthetic(type: AcpStep['type'], source: 'USER' | 'SYSTEM', text?: string): AccumulatorOut[] {
    const out = this.closeSegment('DONE')
    const step: AcpStep = { ...this.base(this.take(), { type, source, target: 'UNKNOWN', status: 'DONE' }), ...(text !== undefined ? { text } : {}) }
    this.opts.persist(step)
    return [...out, { k: 'step', update: step }]
  }

  private chunk(field: Field, content: ContentBlock, messageId: string | null | undefined): AccumulatorOut[] {
    const delta = content.type === 'text' ? content.text : ''
    if (!delta) return []
    const id = messageId ?? undefined
    const out = this.rollover(field, id)
    const seg = (this.segment ??= this.open(id))
    seg[field] += delta
    out.push({ k: 'step', update: { ...seg.step, ...(field === 'text' ? { textDelta: delta } : { thinkingDelta: delta }) } })
    return out
  }

  private rollover(field: Field, messageId: string | undefined): AccumulatorOut[] {
    const seg = this.segment
    if (!seg) return []
    const otherMessage = seg.messageId !== undefined && messageId !== undefined && seg.messageId !== messageId
    return otherMessage || (field === 'thinking' && seg.text !== '') ? this.closeSegment('DONE') : []
  }

  private open(messageId: string | undefined): Segment {
    return { step: this.base(this.take(), { type: 'TEXT_RESPONSE', source: 'MODEL', target: 'TARGET_USER', status: 'ACTIVE' }), messageId, text: '', thinking: '' }
  }

  private closeSegment(status: 'DONE' | 'CANCELED', stopped = false): AccumulatorOut[] {
    const seg = this.segment
    this.segment = undefined
    if (!seg) return []
    const thinking = seg.thinking && (seg.text || !stopped) ? { thinking: seg.thinking } : {}
    const step: AcpStep = { ...seg.step, status, ...(seg.text ? { text: seg.text } : {}), ...thinking }
    this.opts.persist(step)
    return [{ k: 'step', update: step }]
  }

  private call(update: Call): AccumulatorOut[] {
    const prev = this.calls.get(update.toolCallId)
    if (prev && !isOpen(prev)) return []
    const out = prev ? [] : this.closeSegment('DONE')
    const step = prev ? this.merge(prev, update) : this.create(update)
    this.calls.set(update.toolCallId, step)
    if (!isOpen(step)) this.opts.persist(step)
    return [...out, { k: 'step', update: step }]
  }

  private create(call: Call): AcpStep {
    const acp = this.payload(undefined, call)
    const step: AcpStep = {
      ...this.base(this.take(), { type: 'TOOL_CALL', source: 'MODEL', target: 'TARGET_ENVIRONMENT', status: STATUS[acp.status] }),
      tool: toolRefOf(acp, this.opts.toolNames),
      acp,
      ...this.failure(acp)
    }
    return step
  }

  private merge(prev: AcpStep, call: Call): AcpStep {
    const acp = this.payload(prev.acp, call)
    return { ...prev, status: STATUS[acp.status], acp, ...this.failure(acp) }
  }

  private failure(acp: AcpPayload): { error?: string } {
    return acp.status === 'failed' ? { error: failureOf(acp) } : {}
  }

  private settle(step: AcpStep, status: 'ERROR' | 'CANCELED', error?: string): AccumulatorOut {
    const settled: AcpStep = { ...step, status, ...(error !== undefined ? { error } : {}), ...(step.acp ? { acp: { ...step.acp, status: 'failed' } } : {}) }
    this.calls.set(step.acp?.toolCallId ?? step.id, settled)
    this.opts.persist(settled)
    return { k: 'step', update: settled }
  }

  private payload(prev: AcpPayload | undefined, u: Call): AcpPayload {
    const title = u.title ?? prev?.title ?? ''
    const rawInput = u.rawInput ?? prev?.rawInput
    return {
      toolCallId: u.toolCallId,
      kind: u.kind ?? prev?.kind ?? 'other',
      title,
      name: toolNameOf(title, rawInput),
      rawInput,
      rawOutput: clipRaw(u.rawOutput ?? prev?.rawOutput),
      content: u.content ? this.stored(u.content, u.toolCallId) : (prev?.content ?? []),
      locations: u.locations ?? prev?.locations ?? [],
      status: u.status ?? prev?.status ?? 'pending'
    }
  }

  private stored(content: ToolContent[], toolCallId: string): ToolContent[] {
    return content.flatMap((c): ToolContent[] => {
      if (c.type === 'terminal') return []
      if (c.type === 'diff' || c.content.type === 'resource_link') return [c]
      if (c.content.type === 'text') return [{ type: 'content', content: { type: 'text', text: clip(c.content.text) } }]
      const path = this.opts.storeImage?.(c.content, toolCallId)
      return path ? [{ type: 'content', content: { type: 'resource_link', uri: pathToFileURL(path).href, name: 'image', mimeType: c.content.mimeType } }] : []
    })
  }

  private take(): number {
    return this.index++
  }

  private base(index: number, shape: Pick<AcpStep, 'type' | 'source' | 'target' | 'status'>): AcpStep {
    return { id: `${this.opts.cid}:${index}`, trajectoryId: this.opts.cid, parentTrajectoryId: '', index, ...shape }
  }
}
