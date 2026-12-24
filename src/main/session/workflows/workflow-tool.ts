// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AppToolDef, AppToolServer } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import type { EngineWorkflows } from './engine-workflows'

export const START_WORKFLOW = 'start_workflow'

const SHAPE = {
  script: z.string().describe('The workflow script (JavaScript), as described above.'),
  args: z.unknown().optional().describe('Any JSON value; the script reads it as `args`.')
}

const DESCRIPTION = `Start a workflow in the background: a script that runs several agents, each on Claude, Codex or Antigravity. Use it when the user has asked for a workflow, or for several agents or engines working on something. Agents run on this session's engine unless the user named another for it. A skill, memory, rules, CLAUDE.md, AGENTS.md or GEMINI.md that says to use one counts. In a Claude session, use Claude's own Workflow tool when every agent runs on Claude; in Codex and Antigravity, use this for every workflow. Agents start fresh with only their prompt and cannot ask for approval. The result reaches you as a task notification, so carry on and don't wait or poll.

The script is the body of an async JavaScript function: use await, and return the result. It starts with a plain literal \`export const meta = { name: '…', description: '…', phases: [{ title: '…' }] }\`. It can only call:
- \`agent(prompt, { engine, model, effort, label, schema, writes, worktree })\`: the agent's answer as text, or as a parsed object when \`schema\` (a JSON Schema) is given. \`engine\` is "claude", "codex" or "antigravity" (default: this session's); \`model\` and \`effort\` ("low", "medium", "high", "extra") only when the user named them; \`label\` names its row. Agents are read-only by default. For edits set writes: true. Writers share the session folder unless worktree: true starts a new branch from HEAD without uncommitted changes. Avoid overlapping edits. Review each diff. Plan and review sessions cannot grant writes. It throws, with the reason, when the agent fails or its engine isn't available.
- \`parallel([() => agent(…), …])\`: runs them together; one that throws gives null.
- \`pipeline(items, stage1, stage2, …)\`: runs each item through the stages, each called with (previous, item, index); an item whose stage throws gives null.
- \`phase(title)\` starts a phase named in meta.phases; \`log(message)\` shows a line to the user; \`args\` is this call's args.
At most 20 agents in one workflow, 4 at a time. The script has no files, network, timers or modules.`

export const WORKFLOW_TOOLS: readonly AppToolDef[] = [
  { name: START_WORKFLOW, description: DESCRIPTION, shape: SHAPE, annotations: { title: 'Start workflow', openWorldHint: false } }
]

export function workflowToolServer(workflows: Pick<EngineWorkflows, 'start'>): AppToolServer {
  return {
    name: MESSAGE_BUS_SERVER,
    tools: WORKFLOW_TOOLS,
    call: async (origin, tool, args) => {
      const a = z.object(SHAPE).safeParse(args)
      if (tool !== START_WORKFLOW || !a.success) return `Error: invalid arguments for ${tool}.`
      return workflows.start(origin, { script: a.data.script, args: a.data.args })
    }
  }
}
