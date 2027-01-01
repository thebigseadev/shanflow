// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import type { CreatedRequests, RequestsHome, RequestState, RequestsUnread } from '@shared/protocol'
import { hostToolEnv, type HostTool } from '../vcs/push/host-tool-env'
import { DIAG_TIMEOUT_MS, runTool, type GitRun } from '../vcs/push/net-env'
import { parseRequestUrl, type RequestAddress } from './created-links'

export interface HostFacts {
  title: string
  state: RequestState
  createdAt: number
  branch: string
}

export interface HostsRead {
  facts: Map<string, HostFacts>
  unread: CreatedRequests['unread']
}

type RunHostTool = (tool: HostTool, args: string[]) => Promise<GitRun>

interface WireRequest {
  title: string
  state: string
  isDraft?: boolean
  draft?: boolean
  createdAt: string
  headRefName?: string
  sourceBranch?: string
}

interface Asked extends RequestAddress {
  url: string
}

type Reply = Record<string, unknown>

const runHostTool: RunHostTool = async (tool, args) =>
  runTool(tool, args, {
    cwd: homedir(),
    env: { ...(await hostToolEnv(tool)), GH_NO_UPDATE_NOTIFIER: '1' },
    timeoutMs: DIAG_TIMEOUT_MS
  })

const HOSTS = {
  github: {
    tool: 'gh',
    query: (asked: Asked[]) =>
      `query{${asked.map((a, i) => `r${i}:resource(url:"${a.url}"){...on PullRequest{title state isDraft createdAt headRefName}}`).join(' ')}}`,
    pick: (row: unknown) => row as WireRequest | null
  },
  gitlab: {
    tool: 'glab',
    query: (asked: Asked[]) =>
      `query{me:currentUser{username} ${asked.map((a, i) => `r${i}:project(fullPath:"${a.repo}"){mergeRequest(iid:"${a.number}"){title state draft createdAt sourceBranch}}`).join(' ')}}`,
    pick: (row: unknown) => (row as { mergeRequest: WireRequest | null } | null)?.mergeRequest ?? null
  }
} as const

function stateOf(w: WireRequest): RequestState {
  const state = w.state.toLowerCase()
  if (state === 'merged') return 'merged'
  if (state !== 'open' && state !== 'opened') return 'closed'
  return w.isDraft || w.draft ? 'draft' : 'open'
}

function replyOf(stdout: string): Reply | undefined {
  try {
    return (JSON.parse(stdout) as { data?: Reply }).data
  } catch {
    return undefined
  }
}

function whyUnread(stderr: string): RequestsUnread {
  if (stderr.includes('ENOENT')) return 'no-tool'
  return /auth login|HTTP 401|401 Unauthorized|Bad credentials|Invalid token/i.test(stderr) ? 'signed-out' : 'offline'
}

const askHost = (run: RunHostTool, tool: HostTool, hostname: string, query: string): Promise<GitRun> =>
  run(tool, ['api', 'graphql', '--hostname', hostname, '-f', `query=${query}`])

async function readHost(asked: Asked[], run: RunHostTool, into: HostsRead): Promise<void> {
  const { host, hostname } = asked[0]!
  const { tool, query, pick } = HOSTS[host]
  const result = await askHost(run, tool, hostname, query(asked))
  const reply = replyOf(result.stdout)
  if (!reply) {
    into.unread[hostname] = whyUnread(result.stderr)
    return
  }
  const rows = asked.map((_, i) => pick(reply[`r${i}`]))
  rows.forEach((w, i) => {
    if (w)
      into.facts.set(asked[i]!.url, {
        title: w.title,
        state: stateOf(w),
        createdAt: Date.parse(w.createdAt),
        branch: (w.headRefName ?? w.sourceBranch)!
      })
  })
  into.unread[hostname] = host === 'gitlab' && !reply.me && rows.includes(null) ? 'signed-out' : undefined
}

export async function readHosts(urls: string[], run: RunHostTool = runHostTool): Promise<HostsRead> {
  const byHost = Map.groupBy(urls.map((url) => ({ url, ...parseRequestUrl(url) })), (a) => a.hostname)
  const read: HostsRead = { facts: new Map(), unread: {} }
  for (const asked of byHost.values()) await readHost(asked, run, read)
  return read
}

const WHO = {
  github: (_repo: string) => 'query{me:viewer{login}}',
  gitlab: (repo: string) => `query{me:currentUser{username} repo:project(fullPath:${JSON.stringify(repo)}){id}}`
}

export async function signedOutOf({ host, url }: RequestsHome, run: RunHostTool = runHostTool): Promise<boolean> {
  const { host: hostname, pathname } = new URL(url)
  const repo = pathname.replace(/^\/|\/(?:-\/merge_requests|pulls)$/g, '')
  const { stdout, stderr } = await askHost(run, HOSTS[host].tool, hostname, WHO[host](repo))
  const reply = replyOf(stdout)
  return reply ? !reply.me && !reply.repo : whyUnread(stderr) === 'signed-out'
}
