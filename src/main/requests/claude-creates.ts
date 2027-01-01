// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdirSync } from 'fs'
import { join } from 'path'
import type { FrameContentBlock } from '../history/transcript-frame'
import { isKeptCopy } from '../transcript'
import { streamTranscriptFrames, yieldToEventLoop } from '../transcript/stream'
import { createsRequest, isConnectorCreate, pythonCreates, requestLinks, scriptCreates, scriptsRun, type Made } from './created-links'

const CREATE_WORDS = ['.sh', '.py', 'merge_request', 'pull', ' pr', ' mr']
const LINK_WORDS = ['merge_requests/', '/pull/']

const mentions = (line: Buffer, words: string[]): boolean => words.some((word) => line.includes(word))

const mayMatter = (line: Buffer): boolean =>
  line.includes('"tool_use"') ? mentions(line, CREATE_WORDS) : line.includes('"tool_result"') && mentions(line, LINK_WORDS)

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

function createCheck(): (block: FrameContentBlock) => boolean {
  const written: string[] = []
  return ({ name, input }) => {
    const command = textOf(input?.command)
    const viaScript = scriptsRun(command).some((path) => written.some((text) => text.includes(path)))
    const itself = createsRequest(command)
    const file = textOf(input?.file_path)
    const writes = pythonCreates(command) || (/\.(?:sh|py)$/.test(file) && scriptCreates(file, textOf(input?.content)))
    if (itself || writes) written.push(`${file}\n${command}`)
    return itself || viaScript || isConnectorCreate(name ?? '')
  }
}

async function createsIn(file: string): Promise<Made[]> {
  const calls = new Map<string, number | undefined>()
  const creates = createCheck()
  let clock: number | undefined
  const made: Made[] = []
  const settle = (block: FrameContentBlock): void => {
    const at = calls.get(block.tool_use_id!) ?? clock
    if (!calls.has(block.tool_use_id!) || block.is_error || at === undefined) return
    made.push(...requestLinks(JSON.stringify(block.content)).map((url) => ({ url, at })))
  }
  await streamTranscriptFrames(
    file,
    (frame) => {
      const { message, forkedFrom, timestamp } = frame
      if (forkedFrom || isKeptCopy(frame) || !Array.isArray(message?.content)) return
      if (typeof timestamp === 'string') clock = Date.parse(timestamp)
      for (const block of message.content) {
        if (block.type === 'tool_use' && creates(block)) calls.set(block.id!, clock)
        if (block.type === 'tool_result') settle(block)
      }
    },
    mayMatter
  )
  return made
}

function subAgentFiles(transcript: string): string[] {
  const dir = join(transcript.replace(/\.jsonl$/, ''), 'subagents')
  try {
    return readdirSync(dir).filter((name) => /^agent-.*\.jsonl$/.test(name)).map((name) => join(dir, name))
  } catch {
    return []
  }
}

export async function claudeCreates(transcript: string): Promise<Made[]> {
  const made: Made[] = []
  for (const file of [transcript, ...subAgentFiles(transcript)]) {
    made.push(...(await createsIn(file)))
    await yieldToEventLoop()
  }
  return made
}
