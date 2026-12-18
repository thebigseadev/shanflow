// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HookNotePatch, IdentifiedNote, SysNote } from '@shared/protocol'
import type { StartTurnParams } from '../types'

/** A hook's printed output, or '' when it printed only an empty JSON reply such as `{}`. */
export function hookText(m: { output?: string | undefined; stdout?: string | undefined }): string {
  const text = m.output || m.stdout || ''
  return /^\s*(\{\s*\}|\[\s*\])?\s*$/.test(text) ? '' : text
}

interface MemoryRecallFrame {
  mode: 'select' | 'synthesize'
  memories?: { path: string; scope: 'personal' | 'team' | 'organization'; content?: string }[]
}
interface InformationalFrame {
  content: string
  level: 'info' | 'notice' | 'suggestion' | 'warning'
  prevent_continuation?: boolean
}
interface HookStartedFrame {
  hook_id: string
  hook_name?: string
  hook_event?: string
}
interface HookProgressFrame {
  hook_id: string
  output?: string
  stdout?: string
}
interface HookResponseFrame {
  hook_id: string
  output?: string
  stdout?: string
  outcome: 'success' | 'error' | 'cancelled'
}
interface PluginInstallFrame {
  status: 'started' | 'installed' | 'failed' | 'completed'
  name?: string
  error?: string
}
interface LocalCommandOutputFrame {
  content: string
}
interface ModelFallbackFrame {
  original_model?: string
  fallback_model?: string
}

const HOOK_OUTCOME: Record<HookResponseFrame['outcome'], 'ok' | 'blocked' | 'failed'> = {
  success: 'ok',
  cancelled: 'blocked',
  error: 'failed'
}

const SYS_NOTE_SUBTYPES = new Set([
  'memory_recall',
  'informational',
  'hook_started',
  'hook_progress',
  'hook_response',
  'plugin_install',
  'local_command_output',
  'model_refusal_fallback',
  'model_refusal_no_fallback'
])

export class NoteMapper {
  private seq = 0

  public constructor(
    private readonly emit: StartTurnParams['emit'],
    private readonly sessionId: string,
    private readonly currentTurnId: () => string
  ) {}

  public routeSystem(sub: string, msg: unknown, live: boolean): boolean {
    if (!SYS_NOTE_SUBTYPES.has(sub)) return false
    if (live) this.dispatchSysNote(sub, msg)
    return true
  }

  private dispatchSysNote(sub: string, msg: unknown): void {
    switch (sub) {
      case 'memory_recall':
        return this.memory(msg as MemoryRecallFrame, this.frameId(msg))
      case 'informational':
        return this.informational(msg as InformationalFrame, this.frameId(msg))
      case 'hook_started':
        return this.hookStarted(msg as HookStartedFrame)
      case 'hook_progress':
        return this.hookProgress(msg as HookProgressFrame)
      case 'hook_response':
        return this.hookResponse(msg as HookResponseFrame)
      case 'plugin_install':
        return this.plugin(msg as PluginInstallFrame, this.frameId(msg))
      case 'local_command_output':
        return this.addNote(this.frameId(msg), { kind: 'command-output', content: (msg as LocalCommandOutputFrame).content })
      case 'model_refusal_fallback':
        return this.modelFallback(msg as ModelFallbackFrame, this.frameId(msg))
      case 'model_refusal_no_fallback':
        return
    }
  }

  private memory(m: MemoryRecallFrame, id: string): void {
    const memories = m.memories ?? []
    const entries = memories.map((e) => ({ path: e.path, scope: e.scope }))
    const synthesized =
      m.mode === 'synthesize'
        ? memories.map((e) => e.content).filter((c): c is string => !!c).join('\n\n')
        : ''
    this.addNote(id, { kind: 'memory', mode: m.mode, entries, ...(synthesized ? { synthesized } : {}) })
  }

  private informational(m: InformationalFrame, id: string): void {
    this.addNote(id, {
      kind: 'info',
      level: m.level,
      text: m.content,
      ...(m.prevent_continuation ? { preventContinuation: true } : {})
    })
  }

  private hookStarted(m: HookStartedFrame): void {
    this.addNote(m.hook_id, {
      kind: 'hook',
      hookId: m.hook_id,
      phase: 'started',
      ...(m.hook_event ? { event: m.hook_event } : {}),
      ...(m.hook_name ? { command: m.hook_name } : {})
    })
  }

  private hookProgress(m: HookProgressFrame): void {
    const text = hookText(m)
    this.emit({
      type: 'note.updated',
      sessionId: this.sessionId,
      noteId: m.hook_id,
      patch: { phase: 'progress', ...(text ? { text } : {}) }
    })
  }

  private hookResponse(m: HookResponseFrame): void {
    const text = hookText(m)
    const patch: HookNotePatch = { phase: 'done', outcome: HOOK_OUTCOME[m.outcome], ...(text ? { text } : {}) }
    this.emit({ type: 'note.updated', sessionId: this.sessionId, noteId: m.hook_id, patch })
  }

  private plugin(m: PluginInstallFrame, id: string): void {
    this.addNote(id, {
      kind: 'plugin',
      status: m.status,
      ...(m.name ? { name: m.name } : {}),
      ...(m.error ? { error: m.error } : {})
    })
  }

  private modelFallback(m: ModelFallbackFrame, id: string): void {
    this.emit({ type: 'assistant.retracted', sessionId: this.sessionId, turnId: this.currentTurnId() })
    this.addNote(id, { kind: 'model-fallback', from: m.original_model ?? '', to: m.fallback_model ?? '' })
  }

  private addNote(id: string, note: SysNote): void {
    this.emit({ type: 'note.added', sessionId: this.sessionId, note: { ...note, id } as IdentifiedNote })
  }

  private frameId(msg: unknown): string {
    const uuid = (msg as { uuid?: string }).uuid
    return uuid ?? `sn-${this.sessionId.slice(0, 8)}-${++this.seq}`
  }
}
