// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z, type ZodRawShape } from 'zod'
import type { AgentEngine, NestKind, ReviewTarget } from '@shared/protocol'
import { enginesWith } from '@shared/engines'
import { MAX_START_TASKS, isCommitSha, isSafeBranchName } from '@shared/nesting'
import type { AppToolDef, AppToolServer, PeerSendOptions } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'

export interface AgentSessionRow {
  id: string
  title: string
  lastActive: number
}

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
  sendMessage(fromSessionId: string, target: string, message: string, options?: PeerSendOptions): Promise<string>
  startSessions(fromSessionId: string, requests: StartRequest[], signal: AbortSignal): Promise<string>
}

export type SessionStarts = Pick<CrossSessionSends, 'startSessions'>

const LIST_SHAPE = { query: z.string().optional().describe('Optional fuzzy filter over session titles') }

const SEND_SHAPE = {
  target: z
    .string()
    .describe(
      "The target session's id when you have it (from list_sessions or an incoming message), else its name (this project or a linked one)"
    ),
  message: z.string().describe('The full message text to deliver'),
  title: z
    .string()
    .optional()
    .describe('A short headline (3-8 words) both sessions see as the message title, e.g. "Schema migration landed", in the user\'s language'),
  needs_response: z
    .boolean()
    .optional()
    .describe(
      "true when you're waiting on their answer or result — they're asked to reply when done. false when it's for their information and no reply is needed. Leave it out if neither fits."
    ),
  delivery: z
    .enum(['steer', 'queue'])
    .optional()
    .describe(
      "If the session is working: steer joins its running turn; queue waits until that turn ends and starts a new one. Steer when the message changes what it's doing right now (a correction, \"stop that and do this\", an answer it's waiting on); queue new work and anything that can wait. If unsure, queue. Leave it out to steer into a session you started and queue everything else."
    )
}

const REVIEW_TARGET = z.object({
  kind: z
    .enum(['uncommitted', 'base_branch', 'commit'])
    .describe(
      "uncommitted: the uncommitted changes in this folder (the default). base_branch: this branch's commits since it left `branch`. commit: the single commit `sha`."
    ),
  branch: z.string().optional().describe('For base_branch: the branch to compare against, e.g. "main"'),
  sha: z.string().optional().describe('For commit: the commit hash (7-40 hex characters)')
})

const START_TASK = z.object({
  title: z
    .string()
    .describe('A short name for the task (3-8 words, under 60 characters), e.g. "Review the login redirect fix", in the user\'s language. Shown on the card and as the session\'s name.'),
  kind: z
    .enum(['task', 'review'])
    .describe(
      'review: check changes without editing anything. It runs read-only in this folder and is pointed at `review_target` (the uncommitted changes unless you set it). task: anything else, including read-only research or analysis (say in the brief if it must not change files).'
    ),
  brief: z
    .string()
    .describe(
      "The brief, all the new session gets, in the user's language: the task, the files or area, what done looks like, and the goals, decisions and constraints so far that it needs, in your own words for someone who hasn't seen this conversation. Give file paths from the repo root, never absolute: the user may give the session a worktree of its own. Put paths and code identifiers in backticks."
    ),
  engine: z.enum(enginesWith((c) => c.nests) as [AgentEngine, ...AgentEngine[]]).optional().describe("Only when the user named an engine, or one of its models, for this task, or asked for different engines without naming them. Leave it out to use this session's own."),
  model: z
    .string()
    .optional()
    .describe(
      "A model id for that engine, only if a specific one matters, e.g. a cheaper one for mechanical or read-only work. Leave it out to use this session's model (same engine) or that engine's default."
    ),
  effort: z
    .enum(['low', 'medium', 'high', 'extra'])
    .optional()
    .describe("Reasoning effort. Leave it out to use this session's effort (same engine) or that engine's default."),
  review_target: REVIEW_TARGET.optional().describe('For a review: what to look at. Leave it out for the uncommitted changes.'),
  suggested: z
    .boolean()
    .optional()
    .describe(
      'true for a task you offer on your own, such as a follow-up nobody asked for: it waits on the card in every mode. A task the user told you to do, or a step of a plan they approved, is never suggested.'
    ),
  worktree: z
    .boolean()
    .optional()
    .describe(
      "Tasks only: true gives the session a new git worktree, a folder and branch of its own. You judge, task by task, without waiting to be asked; if the user says which they want, that decides it. A worktree fits several features or fixes built in parallel, work to commit, review or merge on its own, and edits, builds or tests that could disturb work here or in another session. This folder (the default, also for several sessions) fits read-only work, work that needs the uncommitted changes here, and changes nobody else's work would touch: a small one, separate files, or a single writer while you aren't editing. If both seem to fit, go by whether the sessions could get in each other's way. A worktree starts from this folder's last commit without the uncommitted changes, needs its dependencies installed, and leaves a branch to merge."
    ),
  worktree_name: z
    .string()
    .optional()
    .describe(
      'With a worktree: a short name for its folder and its branch (`wt/<name>`), in lowercase letters, digits and hyphens, e.g. "login-redirect". A name alone asks for no worktree. The result gives the final name: one already taken gets a number added. Leave it out to name it after the title.'
    )
})

const START_SHAPE = {
  tasks: z.array(START_TASK).min(1).max(MAX_START_TASKS).describe('One task per nested session; several are offered together on one card')
}

export const CROSS_SESSION_TOOLS: readonly AppToolDef[] = [
  {
    name: 'list_sessions',
    description:
      'List other sessions you can message (this project, plus any projects linked to it) to find a target. Returns candidates with id, title, and lastActive. Fuzzy-match the title yourself, then call send_message_to_session with its id.',
    shape: LIST_SHAPE,
    annotations: { title: 'List sessions', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'send_message_to_session',
    waitsOnUser: true,
    description:
      "Message ANOTHER session — in this project, or in a project linked to it (to notify, hand off to, or ask it something). Call this ONCE with the full message text — there are no files to write; we record it durably and deliver it directly to the recipient. The user confirms each send unless they trust that session; a session you started, or the one that started you, needs no confirm. `target` is the other session's id, or its name (if the name matches several sessions or none, the user picks). Related points usually fit in one message, and a reply that only acknowledges isn't needed.",
    shape: SEND_SHAPE,
    annotations: { title: 'Send message to session', openWorldHint: false }
  },
  {
    name: 'start_session',
    waitsOnUser: true,
    description:
      'Start a nested session for a task of its own while you stay with the user (when: see "Nested sessions" in your instructions). A nested session is a real, separate session; the user can open it, talk to it and stop it. It runs on this session\'s engine unless the user named another, or one of its models, for that task (a skill, memory, rules, CLAUDE.md, AGENTS.md or GEMINI.md that applies to the work counts). Asking for a session, a review or a second opinion isn\'t asking for another engine; if they ask for different engines without naming them, you pick. Each call shows the user a card with your title and brief and waits for their answer, per task: Start (with the engine, model and folder they confirm), Do it here (the result gives you the brief to do in this session), or Cancel. In Bypass mode only a `suggested` task shows the card: the others start at once, with at most 4 of your nested sessions running at a time. Pass several independent tasks in one call to offer them together. A started session works on its own and reports back to you here each time its turn ends, so don\'t wait for it, poll it or ask it to report. The brief is all it gets: it starts with none of this conversation. A nested session can\'t start nested sessions of its own. The result says, per task, whether it started (with its session id), that you should do it here (with its brief), or that it wasn\'t started and why.',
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
      return a ? JSON.stringify(sends.listSessionsForAgent(origin, a.query)) : badArgs(tool)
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
  return { name: MESSAGE_BUS_SERVER, tools: CROSS_SESSION_TOOLS, call }
}
