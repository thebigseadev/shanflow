// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  chainFrames,
  classifyUserFrame,
  dedupeTranscriptFrames,
  isCompactNote,
  isKeptCopy,
  pruneDeadBranches,
  readTranscript,
  resumeLeafFromFrames,
  rewoundBranchRoots,
  transcriptPath,
  warmChain
} from '../transcript'
import { loadRewindRoots, recordRewindRoot } from '../transcript/rewind-sidecar'
import type { TranscriptFrame } from './transcript-frame'

export { readTranscript, transcriptPath } from '../transcript'

const wholeChain = (projectPath: string, agentSessionId: string): TranscriptFrame[] =>
  chainFrames(transcriptPath(projectPath, agentSessionId))

export const warmTranscriptChain = (projectPath: string, agentSessionId: string): Promise<void> =>
  warmChain(transcriptPath(projectPath, agentSessionId))

export function recordRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): boolean {
  const frames = wholeChain(projectPath, agentSessionId)
  const cutIdx = frames.findIndex((f) => (typeof f.uuid === 'string' ? f.uuid : undefined) === promptCheckpointUuid)
  if (cutIdx < 0) throw new Error(`The prompt ${promptCheckpointUuid} isn’t in the transcript of ${agentSessionId}`)
  if (cutIdx === 0) return false
  const roots = rewoundBranchRoots(frames, promptCheckpointUuid)
  if (!roots.length) return false
  for (const r of roots) recordRewindRoot(agentSessionId, r)
  return true
}

export type RewindPlan = { fresh: true } | { roots: string[]; resumeAt: string }

export function planRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): RewindPlan | undefined {
  try {
    const frames = wholeChain(projectPath, agentSessionId)
    const cutIdx = frames.findIndex((f) => f.uuid === promptCheckpointUuid)
    if (cutIdx < 0) return undefined
    const opens =
      typeof frames[cutIdx]?.parentUuid !== 'string' &&
      !frames.slice(0, cutIdx).some((f) => typeof f.uuid === 'string' && f.isSidechain !== true)
    if (opens) return { fresh: true }
    const roots = rewoundBranchRoots(frames, promptCheckpointUuid)
    const resumeAt = roots.length ? resumeLeafFromFrames(frames, [...loadRewindRoots(agentSessionId), ...roots]) : undefined
    return resumeAt ? { roots, resumeAt } : undefined
  } catch {
    return undefined
  }
}

export function recordRewindRoots(agentSessionId: string, roots: readonly string[]): void {
  for (const r of roots) recordRewindRoot(agentSessionId, r)
}

export function resumeAtForRewind(projectPath: string, agentSessionId: string): string | undefined {
  const roots = loadRewindRoots(agentSessionId)
  if (!roots.length) return undefined
  try {
    return resumeLeafFromFrames(wholeChain(projectPath, agentSessionId), roots)
  } catch {
    return undefined
  }
}

const REPLAY_TYPES = new Set(['user', 'assistant'])

const REPLAY_MAX_FRAMES = 800

function replayable(frame: TranscriptFrame): boolean {
  if (frame.isSidechain === true || frame.isMeta === true) return false
  if (!REPLAY_TYPES.has(frame.type ?? '') || isKeptCopy(frame) || isCompactNote(frame)) return false
  return !commandEcho(frame)
}

function commandEcho(frame: TranscriptFrame): boolean {
  if (frame.type !== 'user') return false
  const content = (frame as { message?: { content?: unknown } }).message?.content
  const first = typeof content === 'string' ? content : Array.isArray(content) ? content[0] : undefined
  const text = typeof first === 'string' ? first : ((first as { text?: unknown } | undefined)?.text ?? '')
  return typeof text === 'string' && text.trimStart().startsWith('<command-')
}

function trimToCap(frames: TranscriptFrame[]): TranscriptFrame[] {
  if (frames.length <= REPLAY_MAX_FRAMES) return frames
  const tail = frames.slice(frames.length - REPLAY_MAX_FRAMES)
  const firstPrompt = tail.findIndex((f) => f.type === 'user')
  return firstPrompt > 0 ? tail.slice(firstPrompt) : tail
}

function isAllowance(frame: TranscriptFrame): boolean {
  const sent = classifyUserFrame(frame)
  return sent?.kind === 'approval' && !sent.lateAnswers
}

function mainChainFrames(projectPath: string, agentSessionId: string): TranscriptFrame[] {
  const file = transcriptPath(projectPath, agentSessionId)
  try {
    const frames = pruneDeadBranches(dedupeTranscriptFrames(readTranscript(file)), loadRewindRoots(agentSessionId))
    return frames.filter(replayable)
  } catch {
    return []
  }
}

export function replayFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown> {
  return trimToCap(mainChainFrames(projectPath, agentSessionId).filter((f) => !isAllowance(f)))
}

export function replayPromptFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown> {
  return mainChainFrames(projectPath, agentSessionId).filter((f) => f.type === 'user')
}
