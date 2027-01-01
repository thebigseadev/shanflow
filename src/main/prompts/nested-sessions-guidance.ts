// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CLAUDE_AGENTS_GUIDANCE, CODEX_AGENTS_GUIDANCE } from './agents-guidance'
import nestedYaml from './nested-sessions-guidance.yaml'
import { definePromptFile } from './loader'

const P = definePromptFile(nestedYaml, 'nested-sessions-guidance')

const NESTED_MESSAGES = P.render('nested-messages')
export const OTHER_SESSIONS_GUIDANCE = `${P.render('other-sessions')}\n${NESTED_MESSAGES}`

export const AGY_OTHER_SESSIONS_GUIDANCE = `## Other sessions\n\n${NESTED_MESSAGES}`

const INTRO = P.render('intro')
const RULES = P.render('rules')

const LOAD_FIRST = P.render('load-first')

export const NESTED_SESSIONS_GUIDANCE = `${INTRO}\n${RULES}\n\n${CODEX_AGENTS_GUIDANCE}`

export const CODEX_LEFT_COMMANDS_GUIDANCE = P.render('left-commands')

export const CLAUDE_NESTED_SESSIONS_GUIDANCE = `${INTRO}\n${LOAD_FIRST}\n${RULES}\n\n${CLAUDE_AGENTS_GUIDANCE}`
