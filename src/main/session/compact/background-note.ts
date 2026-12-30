// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CompactNoteHost, NoteDue, NoteUse, NoteWritten } from '../../ports/compact-note'
import { COMPACT_NOTE_HANDOVER, COMPACT_NOTE_LINE, COMPACT_NOTE_PROMPT } from '../../prompts/compact-note'

const START_BEFORE_TOKENS = 40_000
const ASK_AGAIN_AFTER_TOKENS = 10_000
const SHORTEST_SUMMARY = 1_000

const isNote = (text: string): boolean => text.length >= SHORTEST_SUMMARY && (text.match(/^## /gm) ?? []).length >= 3

export interface BackgroundNoteConditions {
  isOn(): boolean
  isNearLimit(): boolean
  isIdleCompaction(): boolean
}

export class BackgroundNote implements CompactNoteHost {
  private begun: { tokens: number; limit: number } | undefined
  private failedAt: number | undefined
  private held: { note: string; keep: number } | undefined

  public constructor(private readonly conditions: BackgroundNoteConditions) {}

  public due({ tokens, compactsAt }: NoteDue): { askAt: number } | { prompt: string } {
    if (this.failedAt !== undefined && tokens < this.failedAt) this.failedAt = undefined
    if (compactsAt === undefined || tokens >= compactsAt || !this.conditions.isOn() || this.conditions.isNearLimit())
      return { askAt: tokens + ASK_AGAIN_AFTER_TOKENS }
    const start = this.startAt(compactsAt)
    if (tokens < start) return { askAt: Math.min(start, tokens + ASK_AGAIN_AFTER_TOKENS) }
    this.begun = { tokens, limit: compactsAt }
    return { prompt: COMPACT_NOTE_PROMPT }
  }

  public done({ ok }: NoteWritten): void {
    this.failedAt = ok ? undefined : this.begun?.tokens
  }

  public use(ask: NoteUse): { handover: string; line: string } | undefined {
    this.held = this.fits(ask) ? { note: ask.note, keep: ask.keep } : undefined
    return this.held && { handover: COMPACT_NOTE_HANDOVER, line: COMPACT_NOTE_LINE }
  }

  public again(): { line: string; note: string; keep: number } | undefined {
    return this.held && { line: COMPACT_NOTE_LINE, ...this.held }
  }

  public shown(summary: string): string {
    const words = summary.replace(/<analysis>[\s\S]*?<\/analysis>/, '')
    return this.held && words.length < SHORTEST_SUMMARY ? this.held.note : summary
  }

  public ended(): void {
    this.held = undefined
  }

  private startAt(compactsAt: number): number {
    const start = compactsAt - START_BEFORE_TOKENS
    return this.failedAt === undefined ? start : Math.max(start, this.failedAt + ASK_AGAIN_AFTER_TOKENS)
  }

  private fits({ tokens, note }: NoteUse): boolean {
    const { begun, conditions } = this
    if (!begun || !isNote(note) || !conditions.isOn() || conditions.isIdleCompaction()) return false
    return tokens - begun.tokens <= begun.limit / 2
  }
}
