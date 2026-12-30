// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface NoteDue {
  tokens: number
  compactsAt?: number | undefined
}

export interface NoteWritten {
  ok: boolean
  reason?: string | undefined
  tokens?: number | undefined
}

export interface NoteUse {
  tokens: number
  note: string
  keep: number
}

export interface CompactNote {
  addOn: string
  rules: CompactNoteHost
}

export interface CompactNoteHost {
  due(at: NoteDue): { askAt: number } | { prompt: string }
  done(result: NoteWritten): void
  use(ask: NoteUse): { handover: string; line: string } | undefined
  again(): { line: string; note: string; keep: number } | undefined
  shown(summary: string): string
  ended(): void
}
