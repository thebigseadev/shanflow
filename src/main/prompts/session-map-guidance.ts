// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import mapYaml from './session-map-guidance.yaml'
import { definePromptFile } from './loader'

const P = definePromptFile(mapYaml, 'session-map-guidance')

export const CLAUDE_SESSION_MAP_GUIDANCE = P.render('session-map', { tools: 'the `mcp__shanflow-session-map` tools' })

export const CODEX_SESSION_MAP_GUIDANCE = `${P.render('session-map', { tools: 'the `mcp__shanflow_session_map` tools' })}
Call them directly, without searching \`ALL_TOOLS\` first, e.g. \`await tools.mcp__shanflow_session_map__session_map_read({})\` in \`exec\`.`

export const AGY_SESSION_MAP_GUIDANCE = P.render('session-map', { tools: "the shanflow-session-map server's tools" })

export const SESSION_MAP_ADVICE = P.render('session-map-advice', {})

export const SESSION_MAP_SEND_LINE = P.render('session-map-send-line', {})
