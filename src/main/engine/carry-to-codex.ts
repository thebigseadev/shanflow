// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { mkdirSync, rmSync } from 'fs'
import { writeFile } from 'fs/promises'
import { homedir } from 'os'
import { join } from 'path'
import { codexAgentSessionId } from '@shared/codex'
import type { CarriedConversation, CarrySource, TranscriptStore } from '../ports'
import { readCarry, type CleanedCarry } from '../history/carry-clean'
import { cutBefore } from '../history/transcript-fork'
import type { TranscriptFrame } from '../history/transcript-frame'
import { transcriptPath } from '../transcript'
import { discardRewindRoots, loadRewindRoots } from '../transcript/rewind-sidecar'

export interface CarryToCodexDeps {
  claude: Pick<TranscriptStore, 'deleteTranscript'>
  codex: {
    importClaude(path: string, cwd: string): Promise<string>
  }
}

const scratchDir = (): string => join(homedir(), '.claude', 'projects', 'shanflow-carry')

export async function carryToCodex(deps: CarryToCodexDeps, source: CarrySource, into = source.cwd): Promise<CarriedConversation | undefined> {
  const { agentSessionId, cwd, anchor } = source
  const upTo = anchor === undefined ? undefined : await cutBefore(cwd, agentSessionId, anchor)
  if (upTo === null) return undefined
  return importCarry(deps, await readCarry(transcriptPath(cwd, agentSessionId), loadRewindRoots(agentSessionId), upTo), into)
}

export async function importClaudeCopy(deps: CarryToCodexDeps, copyId: string, cwd: string): Promise<CarriedConversation> {
  return importCarry(deps, await takeCopy(deps.claude, copyId, cwd), cwd)
}

async function importCarry(deps: CarryToCodexDeps, { frames, ...carried }: CleanedCarry, into: string): Promise<CarriedConversation> {
  const file = join(scratchDir(), `${randomUUID()}.jsonl`)
  try {
    mkdirSync(scratchDir(), { recursive: true })
    await writeFile(file, jsonLines([{ cwd: into }, ...datedNow(frames)]))
    return { agentSessionId: codexAgentSessionId(await deps.codex.importClaude(file, into)), ...carried }
  } finally {
    rmSync(file, { force: true })
  }
}

const datedNow = (frames: TranscriptFrame[]): TranscriptFrame[] =>
  frames.map((f, i) => (i === frames.length - 1 ? { ...f, timestamp: new Date().toISOString() } : f))

function* jsonLines(values: object[]): Generator<string> {
  for (const value of values) yield `${JSON.stringify(value)}\n`
}

async function takeCopy(claude: CarryToCodexDeps['claude'], copyId: string, cwd: string): Promise<CleanedCarry> {
  try {
    return await readCarry(transcriptPath(cwd, copyId), loadRewindRoots(copyId))
  } finally {
    await claude.deleteTranscript(cwd, copyId)
    discardRewindRoots(copyId)
  }
}
