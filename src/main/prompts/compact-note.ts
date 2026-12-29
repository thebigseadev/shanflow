// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import noteYaml from './compact-note.yaml'
import { definePromptFile } from './loader'

const P = definePromptFile(noteYaml, 'compact-note')

export const COMPACT_NOTE_PROMPT = P.render('note')
export const COMPACT_NOTE_LINE = P.render('line')
export const COMPACT_NOTE_HANDOVER = P.render('handover', { line: COMPACT_NOTE_LINE })
