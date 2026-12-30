// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'fs'
import type { UsageSnapshot } from '@shared/protocol'
import { extractText } from '../tool-format'
import { isCompactSummary, isKeptCopy, pruneDeadBranches, readTrailing, readTranscriptAsync, restoredSpend, transcriptFrames } from '../transcript'
import { loadRewindRoots } from '../transcript/rewind-sidecar'
import { collectSteps, runYielding, yieldToEventLoop } from '../transcript/stream'
import type { FrameUsage, TranscriptFrame } from './transcript-frame'
import { transcriptPath } from './transcript-read'

const USAGE_TAIL_BYTES = 256 * 1024

export async function latestUsage(projectPath: string, agentSessionId: string): Promise<UsageSnapshot | null> {
  const file = transcriptPath(projectPath, agentSessionId)
  if (!existsSync(file)) return null
  try {
    const deadRoots = loadRewindRoots(agentSessionId)
    const fromTail = deadRoots.length ? null : await tailUsage(file, agentSessionId)
    if (fromTail) return fromTail
    const raw = await readTranscriptAsync(file)
    await yieldToEventLoop()
    const usage = usageOf(pruneDeadBranches(await runYielding(collectSteps(transcriptFrames(raw))), deadRoots))
    return usage && { ...usage, ...restoredSpend(raw, agentSessionId) }
  } catch {
    return null
  }
}

async function tailUsage(file: string, agentSessionId: string): Promise<UsageSnapshot | null> {
  const tail = readTrailing(file, USAGE_TAIL_BYTES)
  const usage = parseLatestUsage(tail.raw)
  if (!usage) return null
  const spend =
    restoredSpend(tail.raw, agentSessionId) ??
    (tail.truncatedBytes ? restoredSpend(await readTranscriptAsync(file), agentSessionId) : undefined)
  return { ...usage, ...spend }
}

export function parseLatestUsage(raw: string, deadRoots: string[] = []): UsageSnapshot | null {
  const frames = transcriptFrames(raw)
  return usageOf(deadRoots.length ? pruneDeadBranches([...frames], deadRoots) : frames)
}

interface Compacted {
  summary: string
  postTokens: unknown
  hasKept: boolean
}

const sizeAfter = ({ summary, postTokens, hasKept }: Compacted): UsageSnapshot | null => {
  if (!summary) return null
  return { contextTokens: hasKept && typeof postTokens === 'number' ? postTokens : Math.round(summary.length / 4) }
}

const promptTokens = (usage: FrameUsage): number =>
  (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)

function usageOf(frames: Iterable<TranscriptFrame>): UsageSnapshot | null {
  let usage: FrameUsage | undefined
  let compacted: Compacted | undefined
  for (const obj of frames) {
    if (isKeptCopy(obj)) {
      if (compacted) compacted.hasKept = true
      continue
    }
    const u = obj.message?.usage
    if (obj.type === 'assistant' && u && typeof u.input_tokens === 'number') {
      usage = u
      compacted = undefined
    }
    if (obj.type === 'system' && obj.subtype === 'compact_boundary')
      compacted = { summary: '', postTokens: obj.compactMetadata?.postTokens, hasKept: false }
    if (compacted && isCompactSummary(obj)) compacted.summary = extractText(obj.message?.content)
  }

  if (compacted) return sizeAfter(compacted)
  return usage ? { contextTokens: promptTokens(usage) } : null
}
