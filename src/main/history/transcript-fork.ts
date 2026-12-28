// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ForkFate } from '../ports'
import { chainFrames, transcriptPath, warmChain } from '../transcript'
import { streamTranscriptFrames } from '../transcript/stream'
import { loadRewindRoots, recordRewindRoot } from '../transcript/rewind-sidecar'

export type CopyTranscript = (agentSessionId: string, upToMessageId: string | undefined, dir: string) => Promise<string>

export async function forkTranscriptBefore(
  copy: CopyTranscript,
  projectPath: string,
  agentSessionId: string,
  anchor: string | undefined
): Promise<ForkFate> {
  const upTo = anchor === undefined ? undefined : await cutBefore(projectPath, agentSessionId, anchor)
  if (upTo === null) return { kind: 'fresh' }
  const forked = await copy(agentSessionId, upTo, projectPath)
  await carryRewoundBranches(projectPath, agentSessionId, forked)
  return { kind: 'forked', agentSessionId: forked }
}

export async function cutBefore(projectPath: string, agentSessionId: string, anchor: string): Promise<string | null> {
  const file = transcriptPath(projectPath, agentSessionId)
  await warmChain(file)
  const frame = chainFrames(file).find((f) => f.uuid === anchor)
  if (!frame) throw new Error(`The prompt ${anchor} isn’t in the transcript of ${agentSessionId}`)
  const parent = frame.subtype === 'compact_boundary' ? frame.logicalParentUuid : frame.parentUuid
  return typeof parent === 'string' ? parent : null
}

async function carryRewoundBranches(projectPath: string, source: string, forked: string): Promise<void> {
  const roots = new Set(loadRewindRoots(source))
  if (!roots.size) return
  await streamTranscriptFrames(transcriptPath(projectPath, forked), (frame) => {
    const from = frame.forkedFrom?.messageUuid
    if (typeof from === 'string' && roots.has(from) && typeof frame.uuid === 'string') recordRewindRoot(forked, frame.uuid)
  })
}
