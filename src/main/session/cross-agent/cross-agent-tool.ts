// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AgentEngine } from '@shared/protocol'
import { enginesWith } from '@shared/engines'
import type { AppToolDef, AppToolServer } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import type { CrossAgents } from './cross-agents'

export const CROSS_AGENT_TOOL = 'run_cross_engine_agent'

const SHAPE = {
  engine: z.enum(enginesWith((c) => c.subAgents) as [AgentEngine, ...AgentEngine[]]).describe("The engine the user named, or whose model they named. If called with none named, use this session's own, never another."),
  description: z.string().describe("A short name for the task (3-6 words) in the user's language, shown in the Background tasks list."),
  prompt: z
    .string()
    .describe(
      "The whole task: it starts with none of this conversation. Name the files or area and what to report back, with the file paths and lines you'll need to check it. It cannot ask anyone anything."
    ),
  writes: z.boolean().optional().describe('Set true to edit in this folder. Read-only by default. Plan and review sessions cannot grant writes.'),
  worktree: z.boolean().optional().describe('With writes, isolate changes on a new branch at HEAD. Uncommitted changes stay behind.'),
  model: z.string().optional().describe("A model id for that engine, only when the user named one. Leave it out for that engine's default."),
  effort: z.enum(['low', 'medium', 'high', 'extra']).optional().describe('Reasoning effort, only when the user named one.')
}

export const CROSS_AGENT_TOOLS: readonly AppToolDef[] = [
  {
    name: CROSS_AGENT_TOOL,
    description:
      'Only for another engine the user named, or one of its models: runs a subagent there. A skill, memory, rules, CLAUDE.md, AGENTS.md or GEMINI.md that says to use one counts as the user naming it. Not for a subagent, a background task or a second opinion with no engine named: use your own subagent tool for that (`Agent` in Claude, `spawn_agent` in Codex, `invoke_subagent` in Antigravity). This one runs in the background. It starts fresh with your prompt, can edit with writes: true and otherwise reads, and shows in the user\'s Background tasks list. Its result comes to you as a task notification when it ends, so carry on and don\'t wait for it or poll. This call\'s reply says whether it started, and if not, why.',
    shape: SHAPE,
    annotations: { title: 'Run sub-agent on another engine', openWorldHint: false }
  }
]

export function crossAgentToolServer(agents: Pick<CrossAgents, 'start'>): AppToolServer {
  return {
    name: MESSAGE_BUS_SERVER,
    tools: CROSS_AGENT_TOOLS,
    call: async (origin, tool, args) => {
      const a = z.object(SHAPE).safeParse(args)
      if (tool !== CROSS_AGENT_TOOL || !a.success) return `Error: invalid arguments for ${tool}.`
      return agents.start(origin, a.data)
    }
  }
}
