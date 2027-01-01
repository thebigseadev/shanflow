// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { promisify } from 'util'
import type { OpenRequest, PrDraft, PrParticipant } from '@shared/protocol'
import { programPath } from '../platform/program-path'
import { fromExists, saysExists } from './already-exists'
import { runGit } from './git-run'
import { parseRemoteUrl } from './push/remote-url'
import { hostToolEnv } from './push/host-tool-env'
import { DIAG_TIMEOUT_MS } from './push/net-env'
import { cached } from './push/tool-cache'

const exec = promisify(execFile)
const glab = async (args: string[], cwd?: string, timeout = 60_000) => {
  const env = await hostToolEnv('glab')
  return exec(programPath('glab', env), args, { cwd, env, timeout, maxBuffer: 32 * 1024 * 1024 })
}

export async function isGitLabRemote(cwd: string): Promise<boolean> {
  try {
    return /gitlab/i.test(parseRemoteUrl(await runGit(cwd, ['remote', 'get-url', 'origin'])).host ?? '')
  } catch {
    return false
  }
}

export const glabInstalled = (): Promise<boolean> =>
  cached('glab-installed', () =>
    glab(['--version']).then(
      () => true,
      () => false
    )
  )

export function mrCreateArgs(draft: PrDraft): string[] {
  const title = draft.title.trim()
  const args = title ? ['mr', 'create', '--title', title, '--description', draft.body] : ['mr', 'create', '--fill']
  const base = draft.base?.trim()
  if (base) args.push('--target-branch', base)
  if (draft.draft) args.push('--draft')
  for (const name of draft.reviewers ?? []) args.push('--reviewer', name)
  for (const name of draft.assignees ?? []) args.push('--assignee', name)
  return [...args, '--yes']
}

export async function createMr(cwd: string, draft: PrDraft): Promise<string> {
  try {
    const { stdout, stderr } = await glab(mrCreateArgs(draft), cwd)
    return `${stdout}\n${stderr}`
  } catch (e) {
    const { stderr, message } = e as Error & { stderr?: string }
    const said = fromExists(stderr?.trim() || message)
    const existing = saysExists(said) && (await openMr(cwd, (await runGit(cwd, ['branch', '--show-current'])).trim()))
    throw new Error(existing ? `${said}\n${existing.url}` : said)
  }
}

interface GlabMr {
  iid: number
  web_url: string
  title: string
  draft: boolean
  source_project_id: number
  target_project_id: number
}

export async function openMr(cwd: string, branch: string): Promise<OpenRequest | null> {
  try {
    const query = `state=opened&source_branch=${encodeURIComponent(branch)}`
    const { stdout } = await glab(['api', `projects/:fullpath/merge_requests?${query}`], cwd, DIAG_TIMEOUT_MS)
    const mr = (JSON.parse(stdout) as GlabMr[]).find((m) => m.source_project_id === m.target_project_id)
    return mr ? { url: mr.web_url, host: 'gitlab', number: mr.iid, title: mr.title, state: mr.draft ? 'draft' : 'open' } : null
  } catch {
    return null
  }
}

interface GlabMember {
  username?: unknown
  name?: unknown
}

export function parseMrParticipants(stdout: string): PrParticipant[] {
  const raw: unknown = JSON.parse(stdout)
  if (!Array.isArray(raw)) return []
  return (raw as GlabMember[]).flatMap((u) => {
    if (typeof u?.username !== 'string') return []
    const participant: PrParticipant = { login: u.username }
    if (typeof u.name === 'string' && u.name) participant.name = u.name
    return [participant]
  })
}

export async function listMrParticipants(cwd: string): Promise<PrParticipant[]> {
  try {
    const { stdout } = await glab(['api', '--paginate', 'projects/:fullpath/members/all'], cwd)
    return parseMrParticipants(stdout)
  } catch {
    return []
  }
}
