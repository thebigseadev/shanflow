// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, fstatSync, openSync, read, readFileSync, readSync } from 'fs'
import { open } from 'fs/promises'
import { promisify } from 'util'
import type { TranscriptFrame } from '../history/transcript-frame'

export const MAX_READ_BYTES = 8 * 1024 * 1024

export interface TrailingRead {
  raw: string
  truncatedBytes: number
}

export function readTrailing(file: string, maxBytes: number): TrailingRead {
  const fd = openSync(file, 'r')
  try {
    const size = fstatSync(fd).size
    if (!Number.isFinite(maxBytes) || size <= maxBytes) {
      return { raw: readFileSync(file, 'utf8'), truncatedBytes: 0 }
    }
    const buf = Buffer.allocUnsafe(maxBytes)
    readSync(fd, buf, 0, maxBytes, size - maxBytes)
    const text = buf.toString('utf8')
    const nl = text.indexOf('\n')
    return { raw: nl >= 0 ? text.slice(nl + 1) : text, truncatedBytes: size - maxBytes }
  } finally {
    closeSync(fd)
  }
}

export interface TrailingBytes {
  buf: Buffer
  start: number
  truncatedBytes: number
}

export async function readTrailingBytes(file: string, maxBytes: number): Promise<TrailingBytes> {
  const fd = openSync(file, 'r')
  try {
    const size = fstatSync(fd).size
    const length = Math.min(size, maxBytes)
    const buf = Buffer.allocUnsafe(length)
    const got = await readFully(fd, buf, size - length, length > MAX_READ_BYTES)
    const bytes = buf.subarray(0, got)
    const truncatedBytes = size - length
    return { buf: bytes, start: truncatedBytes ? bytes.indexOf(0x0a) + 1 : 0, truncatedBytes }
  } finally {
    closeSync(fd)
  }
}

const readAsync = promisify(read)

async function readFully(fd: number, buf: Buffer, position: number, offMain: boolean): Promise<number> {
  let got = 0
  while (got < buf.length) {
    const n = offMain
      ? (await readAsync(fd, buf, got, buf.length - got, position + got)).bytesRead
      : readSync(fd, buf, got, buf.length - got, position + got)
    if (n === 0) break
    got += n
  }
  return got
}

export function* bufferFrames({ buf, start }: Pick<TrailingBytes, 'buf' | 'start'>): Generator<TranscriptFrame> {
  let at = start
  while (at < buf.length) {
    const nl = buf.indexOf(0x0a, at)
    const end = nl < 0 ? buf.length : nl
    const line = buf.toString('utf8', at, end)
    at = end + 1
    if (!line.trim()) continue
    const frame = parseFrameLine(line)
    if (frame) yield frame
  }
}

export function readTranscript(file: string): string {
  return readTrailing(file, MAX_READ_BYTES).raw
}

export async function readTranscriptAsync(file: string): Promise<string> {
  const handle = await open(file, 'r')
  try {
    const size = (await handle.stat()).size
    const length = Math.min(size, MAX_READ_BYTES)
    const buf = Buffer.allocUnsafe(length)
    const { bytesRead } = await handle.read(buf, 0, length, size - length)
    const text = buf.toString('utf8', 0, bytesRead)
    if (size <= MAX_READ_BYTES) return text
    const nl = text.indexOf('\n')
    return nl >= 0 ? text.slice(nl + 1) : text
  } finally {
    await handle.close()
  }
}

export function parseFrameLine(line: string): TranscriptFrame | undefined {
  try {
    const obj: unknown = JSON.parse(line)
    return typeof obj === 'object' && obj !== null ? (obj as TranscriptFrame) : undefined
  } catch {
    return undefined
  }
}

export function* transcriptFrames(raw: string): Generator<TranscriptFrame> {
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const frame = parseFrameLine(line)
    if (frame) yield frame
  }
}

export function* framesContaining(lines: Iterable<string>, needle: string): Generator<TranscriptFrame> {
  for (const line of lines) {
    if (!line.includes(needle)) continue
    const frame = parseFrameLine(line)
    if (frame) yield frame
  }
}

export function dedupeTranscriptFrames(raw: string): TranscriptFrame[] {
  return dedupeFrames(transcriptFrames(raw))
}

export function dedupeFrames(frames: Iterable<TranscriptFrame>): TranscriptFrame[] {
  const seen = new Set<string>()
  const out: TranscriptFrame[] = []
  for (const obj of frames) {
    const uuid = typeof obj.uuid === 'string' ? obj.uuid : undefined
    if (uuid) {
      if (seen.has(uuid)) continue
      seen.add(uuid)
    }
    out.push(obj)
  }
  return out
}

const frameUuid = (f: TranscriptFrame): string | undefined => (typeof f.uuid === 'string' ? f.uuid : undefined)

function deadUuidSet(frames: TranscriptFrame[], deadRoots: string[]): Set<string> {
  const dead = new Set<string>()
  const roots = deadRoots.filter((r) => r)
  if (!roots.length) return dead
  const children = new Map<string, string[]>()
  for (const f of frames) {
    const parent = typeof f.parentUuid === 'string' ? f.parentUuid : undefined
    const uuid = frameUuid(f)
    if (parent && uuid) (children.get(parent) ?? children.set(parent, []).get(parent)!).push(uuid)
  }
  const queue = [...roots]
  while (queue.length) {
    const u = queue.pop()!
    if (dead.has(u)) continue
    dead.add(u)
    for (const c of children.get(u) ?? []) queue.push(c)
  }
  return dead
}

export function pruneDeadBranches(frames: TranscriptFrame[], deadRoots: string[]): TranscriptFrame[] {
  const dead = deadUuidSet(frames, deadRoots)
  if (!dead.size) return frames
  return frames.filter((f) => {
    const uuid = frameUuid(f)
    return !(uuid && dead.has(uuid))
  })
}

export function rewoundBranchRoots(frames: TranscriptFrame[], cutBeforeUuid: string): string[] {
  const cutIdx = frames.findIndex((f) => frameUuid(f) === cutBeforeUuid)
  if (cutIdx < 0) return []
  const tail = frames.slice(cutIdx)
  const tailUuids = new Set<string>()
  for (const f of tail) {
    const u = frameUuid(f)
    if (u) tailUuids.add(u)
  }
  const roots: string[] = []
  for (const f of tail) {
    const u = frameUuid(f)
    if (!u) continue
    const parent = typeof f.parentUuid === 'string' ? f.parentUuid : undefined
    if (!parent || !tailUuids.has(parent)) roots.push(u)
  }
  return roots
}

const CHAINED = new Set(['user', 'assistant', 'attachment', 'system', 'progress'])

const lastMainFrame = (frames: TranscriptFrame[]): TranscriptFrame | undefined => {
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i]
    if (!f || f.isSidechain === true || !CHAINED.has(f.type ?? '')) continue
    if (frameUuid(f)) return f
  }
  return undefined
}

const lastMainUuid = (frames: TranscriptFrame[]): string | undefined => {
  const f = lastMainFrame(frames)
  return f ? frameUuid(f) : undefined
}

const resumableChainUuids = (frames: TranscriptFrame[]): string[] => {
  const byUuid = new Map<string, TranscriptFrame>()
  const copies = new Map<unknown, string>()
  for (const f of frames) {
    const u = frameUuid(f)
    if (u && !byUuid.has(u)) byUuid.set(u, f)
    if (u && f.copyOf) copies.set(f.copyOf, u)
  }
  const newestCopy = (uuid: string): string => {
    const copy = copies.get(uuid)
    return copy ? newestCopy(copy) : uuid
  }
  const chain: string[] = []
  const seen = new Set<string>()
  let cur = lastMainFrame(frames)
  while (cur) {
    const uuid = frameUuid(cur)
    if (!uuid || seen.has(uuid)) break
    seen.add(uuid)
    chain.push(uuid)
    const parent = typeof cur.parentUuid === 'string' ? cur.parentUuid : undefined
    cur = parent ? byUuid.get(newestCopy(parent)) : undefined
  }
  return chain
}

export function resumeLeafAfterRewind(raw: string, deadRoots: string[]): string | undefined {
  if (!deadRoots.length) return undefined
  return resumeLeafFromFrames(dedupeTranscriptFrames(raw), deadRoots)
}

export function resumeLeafFromFrames(deduped: TranscriptFrame[], deadRoots: string[]): string | undefined {
  if (!deadRoots.length) return undefined
  const physicalLeaf = lastMainUuid(deduped)
  const dead = deadUuidSet(deduped, deadRoots)
  const liveLeaf = resumableChainUuids(deduped).find((u) => !dead.has(u))
  return liveLeaf && physicalLeaf && liveLeaf !== physicalLeaf ? liveLeaf : undefined
}
