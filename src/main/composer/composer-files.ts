// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { promisify } from 'util'
import { join, relative } from 'path'
import { readdirSync } from 'fs'
import type { DirEntry, FileRef } from '@shared/protocol'
import { gitIsStub } from '../vcs/git-available'

const exec = promisify(execFile)

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  'release',
  '.next',
  '.cache',
  'coverage'
])
const MAX_FILES = 4000

const isDsStore = (p: string): boolean => p === '.DS_Store' || p.endsWith('/.DS_Store')

const MAX_DIRS = 4000

/** Breadth-first so shallow files and every folder seen on the way survive the caps. */
function walk(root: string): { files: string[]; dirs: string[] } {
  const files: string[] = []
  const dirs: string[] = []
  const queue = [root]
  for (let head = 0; head < queue.length && files.length < MAX_FILES; head++) {
    const dir = queue[head]!
    let entries: import('fs').Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      if (e.name.startsWith('.') && e.name !== '.claude') continue
      const full = join(dir, e.name)
      const rel = relative(root, full).replace(/\\/g, '/')
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || dirs.length >= MAX_DIRS) continue
        queue.push(full)
        dirs.push(`${rel}/`)
      } else if (e.isFile() && files.length < MAX_FILES) {
        files.push(rel)
      }
    }
  }
  return { files, dirs }
}

const LS_FILES_TTL_MS = 4_000

interface Cached<T> {
  value: Promise<T>
  at: number
}

function ttlCached<T>(cache: Map<string, Cached<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  const now = Date.now()
  if (hit && now - hit.at < LS_FILES_TTL_MS) return hit.value
  const value = load()
  cache.set(key, { value, at: now })
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key)
  })
  return value
}

const lsFilesCache = new Map<string, Cached<string[] | null>>()
const candidateCache = new Map<string, Cached<FileRef[]>>()

export function invalidateFileCaches(projectPath: string): void {
  lsFilesCache.delete(projectPath)
  candidateCache.delete(projectPath)
  dirScopeCache.delete(projectPath)
}

function lsFiles(projectPath: string): Promise<string[] | null> {
  if (gitIsStub()) return Promise.resolve(null)
  return ttlCached(lsFilesCache, projectPath, () =>
    exec('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: projectPath,
      maxBuffer: 16 * 1024 * 1024
    }).then(
      ({ stdout }) => stdout.split('\n').filter(Boolean),
      () => null
    )
  )
}

function addAncestorDirs(f: string, ignored: boolean, any: Set<string>, notIgnored: Set<string>): void {
  const parts = f.split('/')
  parts.pop()
  let prefix = ''
  for (const p of parts) {
    prefix += p + '/'
    any.add(prefix)
    if (!ignored) notIgnored.add(prefix)
  }
}

function candidatesFor(projectPath: string): Promise<FileRef[]> {
  return ttlCached(candidateCache, projectPath, () => buildCandidates(projectPath))
}

async function buildCandidates(projectPath: string): Promise<FileRef[]> {
  const listed = await lsFiles(projectPath)
  const inGit = listed !== null
  const walked = inGit ? null : walk(projectPath)
  let files = listed ?? walked?.files ?? []
  let ignoredFiles: string[] = []
  if (inGit) {
    try {
      const { stdout: ig } = await exec(
        'git',
        ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'],
        { cwd: projectPath, maxBuffer: 16 * 1024 * 1024 }
      )
      ignoredFiles = ig.split('\n').filter(Boolean)
    } catch {
    }
  }

  files = files.filter((f) => !isDsStore(f))
  ignoredFiles = ignoredFiles.filter((f) => !isDsStore(f))

  const anyDir = new Set<string>()
  const notIgnoredDir = new Set<string>()
  for (const f of files) addAncestorDirs(f, false, anyDir, notIgnoredDir)
  for (const f of ignoredFiles) addAncestorDirs(f, true, anyDir, notIgnoredDir)
  for (const d of walked?.dirs ?? []) {
    anyDir.add(d)
    notIgnoredDir.add(d)
  }

  return [
    ...files.map((path) => ({ path })),
    ...ignoredFiles.filter((f) => !f.endsWith('/')).map((path) => ({ path, ignored: true })),
    ...[...anyDir].map((path) => (notIgnoredDir.has(path) ? { path } : { path, ignored: true }))
  ]
}

function compareDirEntries(a: DirEntry, b: DirEntry): number {
  const ak = a.kind === 'dir' ? 0 : 1
  const bk = b.kind === 'dir' ? 0 : 1
  if (ak !== bk) return ak - bk
  const ai = a.ignored ? 1 : 0
  const bi = b.ignored ? 1 : 0
  if (ai !== bi) return ai - bi
  return a.name.localeCompare(b.name)
}

interface DirScope {
  nonIgnoredFiles: ReadonlySet<string>
  nonIgnoredDirs: ReadonlySet<string>
  inGit: boolean
}
const dirScopeCache = new Map<string, Cached<DirScope>>()

function dirScope(projectPath: string): Promise<DirScope> {
  return ttlCached(dirScopeCache, projectPath, () => buildDirScope(projectPath))
}

async function buildDirScope(projectPath: string): Promise<DirScope> {
  const listed = await lsFiles(projectPath)
  const files = listed ?? []
  const nonIgnoredDirs = new Set<string>()
  for (const f of files) {
    const parts = f.split('/')
    parts.pop()
    let acc = ''
    for (const p of parts) {
      acc = acc ? `${acc}/${p}` : p
      nonIgnoredDirs.add(acc)
    }
  }
  return { nonIgnoredFiles: new Set(files), nonIgnoredDirs, inGit: listed !== null }
}

export async function listDir(projectPath: string, relDir: string): Promise<DirEntry[]> {
  const rel = relDir.replace(/\\/g, '/').replace(/\/+$/, '')
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel) || rel.split('/').includes('..')) return []
  let dirents: import('fs').Dirent[]
  try {
    dirents = readdirSync(rel === '' ? projectPath : join(projectPath, rel), { withFileTypes: true })
  } catch {
    return []
  }
  const scope = await dirScope(projectPath)
  const entries: DirEntry[] = []
  for (const d of dirents) {
    if (d.name === '.git' || d.name === '.DS_Store') continue
    const isDir = d.isDirectory()
    const path = rel === '' ? d.name : `${rel}/${d.name}`
    const ignored =
      scope.inGit && (isDir ? !scope.nonIgnoredDirs.has(path) : !scope.nonIgnoredFiles.has(path))
    entries.push({ path, name: d.name, kind: isDir ? 'dir' : 'file', ...(ignored ? { ignored: true } : {}) })
  }
  return entries.sort(compareDirEntries)
}

export async function filterFiles(projectPath: string, query: string): Promise<string[]> {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const hasSlash = q.includes('/')
  const candidates = await candidatesFor(projectPath)
  const out: string[] = []
  for (const ref of candidates) {
    if (ref.path.endsWith('/')) continue
    const p = ref.path.toLowerCase()
    if (hasSlash ? p.includes(q) : p.split('/').some((seg) => seg.includes(q))) out.push(ref.path)
  }
  return out
}

export async function searchFiles(projectPath: string, query: string): Promise<FileRef[]> {
  const candidates = await candidatesFor(projectPath)

  const q = query.toLowerCase()
  const key = (f: string, base: string) => (q.includes('/') ? f : base).toLowerCase()
  const scored = candidates
    .map((ref) => ({
      ref,
      base: (ref.path.endsWith('/') ? ref.path.slice(0, -1) : ref.path).split(/[\\/]/).pop() ?? ref.path
    }))
    .filter(({ ref, base }) => !q || key(ref.path, base).includes(q))
    .sort((a, b) => {
      const ai = a.ref.ignored ? 1 : 0
      const bi = b.ref.ignored ? 1 : 0
      if (ai !== bi) return ai - bi
      const ap = key(a.ref.path, a.base).startsWith(q) ? 0 : 1
      const bp = key(b.ref.path, b.base).startsWith(q) ? 0 : 1
      if (ap !== bp) return ap - bp
      return a.ref.path.length - b.ref.path.length
    })
  return scored.slice(0, 50).map((s) => s.ref)
}
