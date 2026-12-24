// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash, randomBytes } from 'crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { loadCursor, saveCursor, type SavedCursor, type ScanCursor } from '../transcript/stream'
import { encodeFacts, hydrateFacts, isCompactFacts, type CompactFacts } from './facts-codec'
import { FactsAccumulator, resumeTranscriptFacts, scanTranscriptFacts, type AccumulatorCarry } from './transcript-facts'

export { hydrateFacts, type CompactFacts } from './facts-codec'

export const FACTS_CACHE_FORMAT = 3

export const RESUMABLE_MTIME_MS = 48 * 60 * 60 * 1000

const LIVE_MAX = 512

export interface FactsFile {
  path: string
  size: number
  mtimeMs: number
  tokensOnly: boolean
}

interface FactsEntry extends FactsFile {
  format: number
  facts: CompactFacts
  resume?: { cursor: SavedCursor; carry: AccumulatorCarry }
}

const live = new Map<string, FactsEntry>()
const madeDirs = new Set<string>()

const entryPath = (dir: string, file: string): string => join(dir, `${createHash('sha1').update(file).digest('hex')}.json`)

function isEntryFor(v: unknown, file: FactsFile): v is FactsEntry {
  const e = v as Partial<FactsEntry> | null
  if (typeof e !== 'object' || e === null || e.format !== FACTS_CACHE_FORMAT) return false
  if (e.path !== file.path || e.tokensOnly !== file.tokensOnly || !isCompactFacts(e.facts)) return false
  return Number.isFinite(e.size) && Number.isFinite(e.mtimeMs)
}

async function readEntry(dir: string, file: FactsFile): Promise<FactsEntry | null> {
  try {
    const entry: unknown = JSON.parse(await readFile(entryPath(dir, file.path), 'utf8'))
    return isEntryFor(entry, file) ? entry : null
  } catch {
    return null
  }
}

async function writeEntry(dir: string, entry: FactsEntry): Promise<void> {
  const target = entryPath(dir, entry.path)
  const tmp = `${target}.${randomBytes(6).toString('hex')}.tmp`
  try {
    if (!madeDirs.has(dir)) await mkdir(dir, { recursive: true })
    madeDirs.add(dir)
    await writeFile(tmp, JSON.stringify(entry))
    await rename(tmp, target)
  } catch {
    await unlink(tmp).catch(() => undefined)
  }
}

function toEntry(file: FactsFile, acc: FactsAccumulator, cursor: ScanCursor): FactsEntry {
  const base = { format: FACTS_CACHE_FORMAT, path: file.path, size: file.size, mtimeMs: file.mtimeMs, tokensOnly: file.tokensOnly }
  if (Date.now() - file.mtimeMs >= RESUMABLE_MTIME_MS) return { ...base, facts: encodeFacts(acc.snapshot()) }
  const { facts, carry } = acc.state()
  return { ...base, facts: encodeFacts(facts), resume: { cursor: saveCursor(cursor), carry } }
}

async function resumed(file: FactsFile, saved: FactsEntry): Promise<FactsEntry | null> {
  if (!saved.resume || file.size <= saved.size) return null
  try {
    const acc = FactsAccumulator.fromState({ facts: hydrateFacts(saved.facts), carry: saved.resume.carry })
    const cursor = await resumeTranscriptFacts(file.path, acc, loadCursor(saved.resume.cursor))
    return cursor ? toEntry(file, acc, cursor) : null
  } catch {
    return null
  }
}

async function scanned(file: FactsFile): Promise<FactsEntry> {
  const acc = new FactsAccumulator(file.tokensOnly)
  const cursor = await scanTranscriptFacts(file.path, acc)
  return toEntry(file, acc, cursor)
}

function remember(entry: FactsEntry): void {
  live.delete(entry.path)
  if (!entry.resume) return
  live.set(entry.path, entry)
  const oldest = live.size > LIVE_MAX ? live.keys().next().value : undefined
  if (oldest !== undefined) live.delete(oldest)
}

export async function loadFileFacts(file: FactsFile, cacheDir: string | null): Promise<CompactFacts> {
  const saved = live.get(file.path) ?? (cacheDir === null ? null : await readEntry(cacheDir, file))
  if (saved && saved.size === file.size && saved.mtimeMs === file.mtimeMs) return saved.facts
  const entry = (saved && (await resumed(file, saved))) ?? (await scanned(file))
  remember(entry)
  if (cacheDir !== null) await writeEntry(cacheDir, entry)
  return entry.facts
}
