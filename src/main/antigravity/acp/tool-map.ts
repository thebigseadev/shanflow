// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ToolRef } from '../step-types'
import type { AcpPayload } from './acp-step'
import type { AgyProfile } from './agy-profile'
import type { ToolContent, ToolKind } from './wire/types'

type Json = Record<string, unknown>

const MCP_NAME = /^mcp__(.+?)__(.+)$/
const AGY_MCP_TITLE = /^(?:Run\s+)?mcp_([^_\s]+)_(\w+)$/
const IDENTIFIER = /^[\w.-]+$/
const RUN_NAME = /^Run\s+(\w+)$/
const PATH_KEYS = ['file_path', 'filePath', 'absolute_path', 'AbsolutePath', 'TargetFile', 'path', 'file', 'Path'] as const
const DIR_KEYS = ['directory_path', 'directory', 'dir', 'path', 'DirectoryPath', 'SearchPath', 'SearchDirectory'] as const
const COMMAND_KEYS = ['CommandLine', 'command_line', 'commandLine', 'command', 'cmd'] as const
const FOLDER_KEYS = ['Cwd', 'cwd', 'working_directory'] as const
const QUERY_KEYS = ['query', 'pattern', 'q'] as const
const URL_KEYS = ['url', 'uri'] as const
const SKILL_TOOLS: ReadonlySet<string> = new Set(['skill_lookup', 'lookup_skill'])

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

function firstString(source: Json, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const v = source[key]
    if (typeof v === 'string' && v) return v
    if (key === 'command' && Array.isArray(v) && v.length) return v.map(String).join(' ')
  }
  return undefined
}

function wrappedMcp(rawInput: unknown): ToolRef | undefined {
  if (!isRecord(rawInput)) return undefined
  const { ServerName: server, ToolName: tool, Arguments: args } = rawInput
  if (typeof server !== 'string' || !server || typeof tool !== 'string' || !tool) return undefined
  return { name: tool, serverName: server, args: isRecord(args) ? args : {} }
}

export function toolNameOf(title: string, rawInput: unknown): string | undefined {
  const wrapped = wrappedMcp(rawInput)
  if (wrapped) return `mcp__${wrapped.serverName}__${wrapped.name}`
  const named = isRecord(rawInput) ? firstString(rawInput, ['toolName', 'tool_name']) : undefined
  const mcp = AGY_MCP_TITLE.exec(title.trim())
  const run = RUN_NAME.exec(title.trim())?.[1]
  return named ?? (mcp ? `mcp__${mcp[1]}__${mcp[2]}` : (run ?? (IDENTIFIER.test(title) ? title : undefined)))
}

export function mcpOf(name: string | undefined): { server: string; tool: string } | undefined {
  const m = name === undefined ? undefined : MCP_NAME.exec(name)
  return m?.[1] && m[2] ? { server: m[1], tool: m[2] } : undefined
}

export function kindOf(p: Pick<AcpPayload, 'kind' | 'name'>, overrides: AgyProfile['toolNames']): ToolKind {
  return (p.name === undefined ? undefined : overrides[p.name]) ?? p.kind
}

export type ToolDiff = Extract<ToolContent, { type: 'diff' }>

export const diffsOf = (content: readonly ToolContent[]): ToolDiff[] => content.filter((c) => c.type === 'diff')

export const diffOf = (content: readonly ToolContent[]): ToolDiff | undefined => diffsOf(content)[0]

export function namedPaths(p: AcpPayload): unknown[] {
  const input: Json = isRecord(p.rawInput) ? p.rawInput : {}
  return [...p.locations.map((l) => l.path), ...PATH_KEYS.map((key) => input[key]).filter((path) => path != null), ...diffsOf(p.content).map((d) => d.path)]
}

export const folderNamed = (rawInput: unknown): string | undefined => (isRecord(rawInput) ? firstString(rawInput, FOLDER_KEYS) : undefined)

type Build = (p: AcpPayload, input: Json, path: string) => ToolRef

const onFile =
  (name: string): Build =>
  (_p, _input, path) => ({ name, args: { file_path: path } })

const BUILD: Partial<Record<ToolKind, Build>> = {
  read: (_p, input, path) => {
    const dir = path ? undefined : firstString(input, DIR_KEYS)
    return dir ? { name: 'list_directory', args: { directory_path: dir } } : { name: 'view_file', args: { file_path: path } }
  },
  edit: onFile('edit_file'),
  delete: onFile('delete_file'),
  move: onFile('move_file'),
  execute: (p, input) => {
    const command = firstString(input, COMMAND_KEYS)
    const cwd = command === undefined ? undefined : firstString(input, FOLDER_KEYS)
    return {
      name: 'run_command',
      args: { command_line: command ?? (typeof p.rawInput === 'string' ? p.rawInput : p.title), ...(cwd ? { Cwd: cwd } : {}), ...(input.BypassSandbox === true ? { BypassSandbox: true } : {}) }
    }
  },
  search: (p, input, path) => {
    const query = firstString(input, QUERY_KEYS) ?? p.title
    const dir = firstString(input, DIR_KEYS)
    if (dir === undefined && !path) return { name: 'search_web', args: { query } }
    return { name: 'search_directory', args: { query, directory_path: dir ?? path } }
  },
  fetch: (p, input) => {
    const url = firstString(input, URL_KEYS)
    return url ? { name: 'read_url_content', args: { url } } : { name: 'search_web', args: { query: firstString(input, QUERY_KEYS) ?? p.title } }
  }
}

export function mcpRefOf(p: Pick<AcpPayload, 'name' | 'rawInput'>): ToolRef | undefined {
  const wrapped = wrappedMcp(p.rawInput)
  if (wrapped) return wrapped
  const mcp = mcpOf(p.name)
  return mcp ? { name: mcp.tool, serverName: mcp.server, args: isRecord(p.rawInput) ? p.rawInput : {} } : undefined
}

export function toolRefOf(p: AcpPayload, overrides: AgyProfile['toolNames']): ToolRef {
  const mcp = mcpRefOf(p)
  if (mcp) return mcp
  const input: Json = isRecord(p.rawInput) ? p.rawInput : {}
  if (p.name !== undefined && SKILL_TOOLS.has(p.name)) return { name: p.name, args: input }
  const path = p.locations[0]?.path ?? diffOf(p.content)?.path ?? firstString(input, PATH_KEYS) ?? ''
  const build = BUILD[kindOf(p, overrides)]
  return build ? build(p, input, path) : { name: p.name ?? p.kind, args: { ...input, title: p.title } }
}

const firstLine = (text: string): string => text.split('\n', 1)[0]?.trim() ?? ''

function rawText(raw: unknown): string {
  if (typeof raw === 'string') return raw
  if (!isRecord(raw)) return ''
  const whole = firstString(raw, ['combined_output', 'output', 'text'])
  if (whole !== undefined) return whole
  return [raw.stdout, raw.stderr].filter((s): s is string => typeof s === 'string' && s !== '').join('\n')
}

export function resultText(p: Pick<AcpPayload, 'content' | 'rawOutput'>): string {
  const texts = p.content.flatMap((c) => (c.type === 'content' && c.content.type === 'text' ? [c.content.text] : []))
  return texts.length ? texts.join('\n') : rawText(p.rawOutput)
}

export function exitCodeOf(rawOutput: unknown): number | undefined {
  if (!isRecord(rawOutput)) return undefined
  const code = rawOutput.exit_code ?? rawOutput.exitCode
  return typeof code === 'number' ? code : undefined
}

export function failureOf(p: Pick<AcpPayload, 'content' | 'rawOutput'>): string {
  const code = exitCodeOf(p.rawOutput)
  return code ? `exit ${code}` : firstLine(resultText(p))
}
