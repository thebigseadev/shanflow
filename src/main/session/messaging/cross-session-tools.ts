// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z, type ZodRawShape } from 'zod'
import type { AgentEngine, NestKind, ReviewTarget } from '@shared/protocol'
import { enginesWith } from '@shared/engines'
import { MAX_START_TASKS, isCommitSha, isSafeBranchName } from '@shared/nesting'
import type { AppToolDef, AppToolServer, PeerSendOptions } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import toolsYaml from '../../prompts/cross-session-tools.yaml'
import { definePromptFile } from '../../prompts/loader'
import type { AgentSessionRow } from './session-list'
import type { GuidelineNotes } from './guideline-notes'

export interface StartRequest {
  title: string
  kind: NestKind
  brief: string
  engine?: AgentEngine | undefined
  model?: string | undefined
  effort?: 'low' | 'medium' | 'high' | 'extra' | undefined
  target?: ReviewTarget | undefined
  suggested?: boolean | undefined
  worktree?: boolean | undefined
  worktreeName?: string | undefined
}

export interface CrossSessionSends {
  listSessionsForAgent(fromSessionId: string, query?: string): AgentSessionRow[]
  sessionListNote?(fromSessionId: string): string | undefined
  readonly guidelines?: Pick<GuidelineNotes, 'saw' | 'startOfSendTool'>
  sendMessage(fromSessionId: string, target: string, message: string, options?: PeerSendOptions): Promise<string>
  startSessions(fromSessionId: string, requests: StartRequest[], signal: AbortSignal): Promise<string>
}

export type SessionStarts = Pick<CrossSessionSends, 'startSessions'>

const P = definePromptFile(toolsYaml, 'cross-session-tools')

const LIST_SHAPE = { query: z.string().optional().describe(P.render('list_sessions.query')) }

const SEND_SHAPE = {
  target: z.string().describe(P.render('send_message_to_session.target')),
  message: z.string().describe(P.render('send_message_to_session.message')),
  title: z.string().optional().describe(P.render('send_message_to_session.title')),
  needs_response: z.boolean().optional().describe(P.render('send_message_to_session.needs_response')),
  delivery: z.enum(['steer', 'queue']).optional().describe(P.render('send_message_to_session.delivery'))
}

const REVIEW_TARGET = z.object({
  kind: z.enum(['uncommitted', 'base_branch', 'commit']).describe(P.render('start_session.review_target.kind')),
  branch: z.string().optional().describe(P.render('start_session.review_target.branch')),
  sha: z.string().optional().describe(P.render('start_session.review_target.sha'))
})

const START_TASK = z.object({
  title: z.string().describe(P.render('start_session.title')),
  kind: z.enum(['task', 'review']).describe(P.render('start_session.kind')),
  brief: z.string().describe(P.render('start_session.brief')),
  engine: z.enum(enginesWith((c) => c.nests) as [AgentEngine, ...AgentEngine[]]).optional().describe(P.render('start_session.engine')),
  model: z.string().optional().describe(P.render('start_session.model')),
  effort: z.enum(['low', 'medium', 'high', 'extra']).optional().describe(P.render('start_session.effort')),
  review_target: REVIEW_TARGET.optional().describe(P.render('start_session.review_target')),
  suggested: z.boolean().optional().describe(P.render('start_session.suggested')),
  worktree: z.boolean().optional().describe(P.render('start_session.worktree')),
  worktree_name: z.string().optional().describe(P.render('start_session.worktree_name'))
})

const START_SHAPE = {
  tasks: z.array(START_TASK).min(1).max(MAX_START_TASKS).describe(P.render('start_session.tasks'))
}

export const CROSS_SESSION_TOOLS: readonly AppToolDef[] = [
  {
    name: 'list_sessions',
    description: P.render('list_sessions'),
    shape: LIST_SHAPE,
    annotations: { title: 'List sessions', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'send_message_to_session',
    waitsOnUser: true,
    description: P.render('send_message_to_session'),
    shape: SEND_SHAPE,
    annotations: { title: 'Send message to session', openWorldHint: false }
  },
  {
    name: 'start_session',
    waitsOnUser: true,
    description: P.render('start_session'),
    shape: START_SHAPE,
    annotations: { title: 'Start nested session', openWorldHint: false }
  }
]

function parsed<S extends ZodRawShape>(shape: S, args: Record<string, unknown>): z.infer<z.ZodObject<S>> | null {
  const result = z.object(shape).safeParse(args)
  return result.success ? result.data : null
}

const badArgs = (tool: string): string => `Error: invalid arguments for ${tool}.`

type StartTaskArgs = z.infer<typeof START_TASK>
type TargetArgs = z.infer<typeof REVIEW_TARGET>

function reviewTarget(t: TargetArgs | undefined): ReviewTarget | string {
  if (!t || t.kind === 'uncommitted') return { kind: 'uncommitted' }
  if (t.kind === 'base_branch') {
    const branch = t.branch ?? ''
    return isSafeBranchName(branch) ? { kind: 'base-branch', branch } : `review_target.branch ${JSON.stringify(branch)} isn't a valid branch name`
  }
  const sha = t.sha ?? ''
  return isCommitSha(sha) ? { kind: 'commit', sha } : `review_target.sha ${JSON.stringify(sha)} isn't a commit hash (7-40 hex characters)`
}

function startRequests(tasks: StartTaskArgs[]): StartRequest[] | string {
  const requests: StartRequest[] = []
  for (const t of tasks) {
    const target = t.kind === 'review' ? reviewTarget(t.review_target) : undefined
    if (typeof target === 'string') return `Error: ${target}. Nothing was started.`
    const { title, kind, brief, engine, model, effort, suggested, worktree_name: worktreeName } = t
    const worktree = kind === 'task' && t.worktree
    const place = { ...(worktree && { worktree }), ...(worktreeName && { worktreeName }) }
    requests.push({ title, kind, brief, engine, model, effort, ...(target && { target }), ...(suggested && { suggested }), ...place })
  }
  return requests
}

export function crossSessionServer(sends: CrossSessionSends): AppToolServer {
  const call: AppToolServer['call'] = async (origin, tool, args, signal) => {
    if (tool === 'list_sessions') {
      const a = parsed(LIST_SHAPE, args)
      if (!a) return badArgs(tool)
      if (!a.query?.trim()) sends.guidelines?.saw(origin)
      const note = sends.sessionListNote?.(origin)
      return `${note ? `${note}\n` : ''}${JSON.stringify(sends.listSessionsForAgent(origin, a.query))}`
    }
    if (tool === 'send_message_to_session') {
      const a = parsed(SEND_SHAPE, args)
      if (!a) return badArgs(tool)
      return sends.sendMessage(origin, a.target, a.message, { title: a.title, needsResponse: a.needs_response, delivery: a.delivery, signal })
    }
    if (tool === 'start_session') {
      const a = parsed(START_SHAPE, args)
      if (!a) return badArgs(tool)
      const requests = startRequests(a.tasks)
      return typeof requests === 'string' ? requests : sends.startSessions(origin, requests, signal)
    }
    return `Error: unknown tool "${tool}" on ${MESSAGE_BUS_SERVER}.`
  }
  const startOfDescription = (origin: string, tool: string): string =>
    (tool === 'send_message_to_session' && sends.guidelines?.startOfSendTool(origin)) || ''
  return { name: MESSAGE_BUS_SERVER, tools: CROSS_SESSION_TOOLS, startOfDescription, call }
}
