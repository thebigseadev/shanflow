// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import agentsYaml from './agents-guidance.yaml'
import { definePromptFile } from './loader'

const P = definePromptFile(agentsYaml, 'agents-guidance')

const crossAgent = (engine: AgentEngine): string => P.render('cross-agent', { own: P.render(`own-${engine}`) })
const CROSS_AGENT_RULES = P.render('cross-agent-rules')
const CROSS_AGENT_LOAD_FIRST = P.render('cross-agent-load-first')

const WORKFLOW = P.render('workflow')
const WORKFLOW_CLAUDE = P.render('workflow-claude')
const WORKFLOW_RULES = P.render('workflow-rules')

const EXTERNAL_WORKFLOW_GUIDANCE = `${WORKFLOW}\n- Use start_workflow for every workflow.\n${WORKFLOW_RULES}`

export const AGY_AGENTS_GUIDANCE = `${crossAgent('antigravity')}\n${CROSS_AGENT_RULES}\n\n${EXTERNAL_WORKFLOW_GUIDANCE}`

export const CODEX_AGENTS_GUIDANCE = `${crossAgent('codex')}\n${CROSS_AGENT_RULES}\n\n${EXTERNAL_WORKFLOW_GUIDANCE}`

export const CLAUDE_AGENTS_GUIDANCE = `${crossAgent('claude')}\n${CROSS_AGENT_LOAD_FIRST}\n${CROSS_AGENT_RULES}\n\n${WORKFLOW}\n${WORKFLOW_CLAUDE}\n${WORKFLOW_RULES}`
