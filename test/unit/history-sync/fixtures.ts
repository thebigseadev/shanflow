import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encodeProjectDir } from '../../../src/main/transcript/location'

export interface Sandbox {
  root: string
  claudeHome: string
  codexHome: string
  work: string
  cleanup(): void
}

export function sandbox(): Sandbox {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'shanflow-hs-')))
  const claudeHome = join(root, 'claude')
  const codexHome = join(root, 'codex')
  const work = join(root, 'work')
  mkdirSync(join(claudeHome, 'projects'), { recursive: true })
  mkdirSync(join(codexHome, 'sessions'), { recursive: true })
  mkdirSync(work, { recursive: true })
  return { root, claudeHome, codexHome, work, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

export function makeFolder(sb: Sandbox, name: string): string {
  const p = join(sb.work, name)
  mkdirSync(p, { recursive: true })
  return p
}

export function claudeLines(cwd: string, sessionId: string, prompt = 'Add a login page'): string[] {
  return [
    JSON.stringify({ type: 'queue-operation', operation: 'enqueue', sessionId }),
    JSON.stringify({ type: 'user', cwd, sessionId, message: { role: 'user', content: prompt } }),
    JSON.stringify({ type: 'assistant', cwd, sessionId, message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } })
  ]
}

export function writeClaudeSession(
  sb: Sandbox,
  cwd: string,
  opts: { dirName?: string; id?: string; lines?: string[]; mtimeMs?: number } = {}
): string {
  const id = opts.id ?? randomUUID()
  const dir = join(sb.claudeHome, 'projects', opts.dirName ?? encodeProjectDir(cwd))
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${id}.jsonl`)
  writeFileSync(file, (opts.lines ?? claudeLines(cwd, id)).join('\n') + '\n')
  if (opts.mtimeMs !== undefined) utimesSync(file, opts.mtimeMs / 1000, opts.mtimeMs / 1000)
  return file
}

export function writeCodexRollout(sb: Sandbox, cwd: string, opts: { id?: string; day?: string; mtimeMs?: number } = {}): string {
  const id = opts.id ?? randomUUID()
  const [y, m, d] = (opts.day ?? '2026-12-01').split('-') as [string, string, string]
  const dir = join(sb.codexHome, 'sessions', y, m, d)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `rollout-${y}-${m}-${d}T10-00-00-${id}.jsonl`)
  writeFileSync(file, JSON.stringify({ type: 'session_meta', payload: { id, cwd } }) + '\n')
  if (opts.mtimeMs !== undefined) utimesSync(file, opts.mtimeMs / 1000, opts.mtimeMs / 1000)
  return file
}
