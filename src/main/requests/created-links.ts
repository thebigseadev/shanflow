// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RequestHost } from '@shared/protocol'
import { shellCommand } from '../tool-danger'

const { at, flatten, opts, rest, gitOpts } = shellCommand

const ARGS = String.raw`(?:"(?:\\.|[^"\\])*"|'[^']*'|[^;&|\n"'])*`
const METHOD = String.raw`(?:-[a-zA-Z]*X\s*|--(?:request|method)[=\s]\s*)["']?`
const LIST_URL = String.raw`\s["']?[^\s"']*\/(?:merge_requests|pulls)(?:\?[^\s"']*)?["']?(?=\s|$|[;&|)])`

const postsToList = (tool: string, sends: string): RegExp =>
  at(tool, String.raw`(?!${ARGS}\s(?:${METHOD}GET\b|-[a-zA-Z]*G\b|--get\b))(?=${ARGS}\s(?:${METHOD}POST\b|${sends}))${ARGS}${LIST_URL}`)

const CREATES: readonly RegExp[] = [
  at(String.raw`gh(?:\.exe)?`, String.raw`${opts}\s+pr${opts}\s+(?:create|new)\b`),
  at(String.raw`glab(?:\.exe)?`, String.raw`${opts}\s+mr${opts}\s+(?:create|new)\b`),
  at('git', String.raw`${gitOpts}push\b${rest}\bmerge_request\.create\b`),
  postsToList(String.raw`curl(?:\.exe)?`, String.raw`-d|-F\b|--(?:data|json|form)\b`),
  postsToList(String.raw`(?:gh|glab)(?:\.exe)?\s+api`, String.raw`-[fF]\b|--(?:field|raw-field|input)\b`)
]

const PYTHON = String.raw`python[\d.]*`
const RUNS_PYTHON = at(PYTHON)
const NAMES_LIST = /\/(?:merge_requests|pulls)["']/
const SENDS = /["']POST["']|\.post\(|\b(?:data|json)\s*=(?!\s*None\b)/
const TO_ONE_REQUEST = /["'](?:PUT|PATCH)["']|\.(?:put|patch)\(|["']\/\d+["'/]/

export const pythonCreates = (code: string): boolean => NAMES_LIST.test(code) && SENDS.test(code) && !TO_ONE_REQUEST.test(code)

export const createsRequest = (command: string): boolean => {
  const flat = flatten(command)
  return CREATES.some((rule) => rule.test(flat)) || (pythonCreates(flat) && RUNS_PYTHON.test(flat))
}

export const scriptCreates = (path: string, text: string): boolean => (path.endsWith('.py') ? pythonCreates(text) : createsRequest(text))

const SCRIPT = String.raw`[^\s"';&|()<>{}]+\.(?:sh|py)(?![\w.])`
const RUNS_SCRIPT: readonly RegExp[] = [
  at(`bash|sh|zsh|source|${PYTHON}`, String.raw`(?:\s+-\w+)*\s+["']?${SCRIPT}`),
  at(String.raw`[^\s"';&|()<>{}/]+\.(?:sh|py)`)
]

export const scriptsRun = (command: string): string[] => {
  const flat = flatten(command)
  return RUNS_SCRIPT.flatMap((rule) => [...flat.matchAll(new RegExp(rule, 'g'))].map(([run]) => /[^\s"';&|({`]+$/.exec(run)![0]))
}

const CONNECTOR_CREATE = /^mcp__.+__create_(?:pull|merge)_request$/

export const isConnectorCreate = (tool: string): boolean => CONNECTOR_CREATE.test(tool)

export interface Made {
  url: string
  at: number
}

const GITHUB_LINK = String.raw`https?:\/\/[\w.:-]+\/[\w.-]+\/[\w.-]+\/pull\/\d+`
const GITLAB_LINK = String.raw`https?:\/\/[\w.:-]+\/(?!api\/v\d)[\w./-]+?\/(?:-\/)?merge_requests\/\d+`

export const requestLinks = (output: string): string[] => [
  ...new Set(output.match(new RegExp(`${GITHUB_LINK}|${GITLAB_LINK}`, 'g')) ?? [])
]

export interface RequestAddress {
  host: RequestHost
  hostname: string
  repo: string
  number: number
}

export function parseRequestUrl(url: string): RequestAddress {
  const [, hostname, repo, kind, number] = /^https?:\/\/([^/]+)\/(.+?)\/(?:-\/)?(pull|merge_requests)\/(\d+)$/.exec(url)!
  return { host: kind === 'pull' ? 'github' : 'gitlab', hostname: hostname!, repo: repo!, number: Number(number) }
}
