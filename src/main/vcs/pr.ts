// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { OpenRequest, PrDraft, PrParticipant } from '@shared/protocol'
import { fromExists } from './already-exists'
import { createMr, isGitLabRemote, listMrParticipants, openMr } from './gitlab'
import { gh } from './push/gh'

export async function createPr(cwd: string, draft: PrDraft): Promise<string> {
  if (await isGitLabRemote(cwd)) return createMr(cwd, draft)
  const title = draft.title.trim()
  const args = title
    ? ['pr', 'create', '--title', title, '--body', draft.body]
    : ['pr', 'create', '--fill']
  const base = draft.base?.trim()
  if (base) args.push('--base', base)
  if (draft.draft) args.push('--draft')
  for (const login of draft.reviewers ?? []) args.push('--reviewer', login)
  for (const login of draft.assignees ?? []) args.push('--assignee', login)
  const run = await gh(args, { cwd, timeoutMs: 60_000 })
  if (!run.ok) throw new Error(fromExists(run.stderr.trim()) || 'gh pr create failed')
  return run.stdout
}

interface GhPr {
  number: number
  url: string
  state: string
  isDraft: boolean
  title: string
  headRefName: string
}

export async function openRequest(cwd: string, branch: string): Promise<OpenRequest | null> {
  if (await isGitLabRemote(cwd)) return openMr(cwd, branch)
  const run = await gh(['pr', 'view', '--json', 'number,url,state,isDraft,title,headRefName'], { cwd })
  if (!run.ok) return null
  const { number, url, state, isDraft, title, headRefName } = JSON.parse(run.stdout) as GhPr
  if (state !== 'OPEN' || headRefName !== branch) return null
  return { url, host: 'github', number, title, state: isDraft ? 'draft' : 'open' }
}

interface GhUser {
  login?: unknown
  name?: unknown
}

export function parsePrParticipants(stdout: string): PrParticipant[] {
  const raw: unknown = JSON.parse(stdout)
  if (!Array.isArray(raw)) return []
  return (raw as GhUser[]).flatMap((u) => {
    if (typeof u?.login !== 'string') return []
    const participant: PrParticipant = { login: u.login }
    if (typeof u.name === 'string' && u.name) participant.name = u.name
    return [participant]
  })
}

export async function listPrParticipants(cwd: string): Promise<PrParticipant[]> {
  if (await isGitLabRemote(cwd)) return listMrParticipants(cwd)
  try {
    const run = await gh(['api', '--paginate', 'repos/{owner}/{repo}/assignees'], { cwd })
    return run.ok ? parsePrParticipants(run.stdout) : []
  } catch {
    return []
  }
}
