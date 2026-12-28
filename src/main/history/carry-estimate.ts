// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FrameContentBlock, TranscriptFrame } from './transcript-frame'

const NOTE_CAP = 2000
const RESULT_CAP = 4000

interface ImporterMessage {
  text: string
  user: boolean
}

interface Part {
  text: string
  result: boolean
}

const capped = (s: string, n: number): string => {
  const chars = Array.from(s.slice(0, 2 * (n + 1)))
  return chars.length <= n ? s : `${chars.slice(0, n - 3).join('')}...`
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function inputLines(input: unknown): string[] {
  if (!isRecord(input)) return input === undefined ? [] : [`input: ${capped(JSON.stringify(input), NOTE_CAP)}`]
  const file = typeof input.file_path === 'string' ? input.file_path : input.file
  const lines = [
    ...(typeof input.description === 'string' ? [`description: ${input.description}`] : []),
    ...(typeof input.command === 'string' ? [`command: ${input.command}`] : []),
    ...(typeof file === 'string' ? [`file: ${file}`] : [])
  ]
  return lines.length ? lines : [`input: ${capped(JSON.stringify(input), NOTE_CAP)}`]
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.flatMap((c: unknown) => (isRecord(c) && typeof c.text === 'string' && c.text ? [c.text] : [])).join('\n')
}

function part(b: FrameContentBlock): Part | undefined {
  switch (b.type) {
    case 'text':
      return b.text ? { text: b.text, result: false } : undefined
    case 'tool_use':
      return { text: [`[external_agent_tool_call: ${b.name ?? 'unknown'}]`, ...inputLines(b.input), '[/external_agent_tool_call]'].join('\n'), result: false }
    case 'tool_result': {
      const label = b.is_error === true ? '[external_agent_tool_result: error]' : '[external_agent_tool_result]'
      const text = resultText(b.content)
      return { text: [label, ...(text ? [capped(text, RESULT_CAP)] : []), '[/external_agent_tool_result]'].join('\n'), result: true }
    }
    case 'thinking':
    case undefined:
      return undefined
    default:
      return { text: `[external unsupported block: ${b.type}]`, result: false }
  }
}

export function importerMessage(f: TranscriptFrame): ImporterMessage | undefined {
  if ((f.type !== 'user' && f.type !== 'assistant') || f.isMeta === true || f.isSidechain === true) return undefined
  const content = f.message?.content
  if (typeof content === 'string') return content.trim() ? { text: content, user: f.type === 'user' } : undefined
  if (!Array.isArray(content)) return undefined
  const parts = content.flatMap((b) => {
    const p = isRecord(b) ? part(b) : undefined
    return p ? [p] : []
  })
  const text = parts.flatMap((p) => (p.text.trim() ? [p.text] : [])).join('\n\n')
  return text ? { text, user: f.type === 'user' && !parts.every((p) => p.result) } : undefined
}

export const tokensOf = (bytes: number): number => Math.ceil(bytes / 4)

export function importerTokens(frames: readonly TranscriptFrame[]): number {
  const messages = frames.flatMap((f) => importerMessage(f) ?? [])
  const first = messages.findIndex((m) => m.user)
  return first < 0 ? 0 : tokensOf(messages.slice(first).reduce((n, m) => n + Buffer.byteLength(m.text, 'utf8'), 0))
}
