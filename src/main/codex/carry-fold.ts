// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CarriedEntry, HistoryItem } from '@shared/protocol'
import { COMPACT_CONTINUATION_PREFIX, parseCarryFrame } from '../transcript'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { Turn } from './server/protocol/v2/Turn'

export const IMPORTED_TURN = 'external-import-turn-'
const IMPORT_MARKER = '<EXTERNAL SESSION IMPORTED>'
const TOOL_RESULT = '[external_agent_tool_result'
const TOOL_CALL = /^\[external_agent_tool_call: (.+)\]$/
const TOOL_DETAIL = /^(?:description|command|file): (.+)$/

const turnNumber = (turn: Turn): number => Number(turn.id.slice(IMPORTED_TURN.length))

export function foldCarried(turns: Turn[]): { carried: HistoryItem[]; rest: Turn[] } {
  const end = turns.findIndex((t) => !t.id.startsWith(IMPORTED_TURN))
  const lead = end < 0 ? turns : turns.slice(0, end)
  if (!lead.length) return { carried: [], rest: turns }
  const ordered = [...lead].sort((a, b) => turnNumber(a) - turnNumber(b))
  const entries = ordered.flatMap((turn, i) => turn.items.flatMap((item) => carriedEntries(item, i === 0)))
  const frame = entries.length === 1 && entries[0]?.kind === 'prompt' ? parseCarryFrame(entries[0].text) : undefined
  const carried: HistoryItem = frame ? { kind: 'carried', from: frame.from, entries: frame.entries } : { kind: 'carried', from: 'claude', entries }
  return { carried: [carried], rest: turns.slice(lead.length) }
}

function carriedEntries(item: ThreadItem, first: boolean): CarriedEntry[] {
  if (item.type === 'userMessage') {
    const text = item.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n')
    return [{ kind: first && text.startsWith(COMPACT_CONTINUATION_PREFIX) ? 'summary' : 'prompt', text }]
  }
  if (item.type !== 'agentMessage' || item.text.trim() === IMPORT_MARKER || item.text.startsWith(TOOL_RESULT)) return []
  const tool = toolLine(item.text)
  return [tool === undefined ? { kind: 'answer', text: item.text } : { kind: 'tool', text: tool }]
}

function toolLine(text: string): string | undefined {
  const [head = '', next = ''] = text.split('\n')
  const name = TOOL_CALL.exec(head)?.[1]
  if (name === undefined) return undefined
  const detail = TOOL_DETAIL.exec(next)?.[1]
  return detail ? `${name}: ${detail}` : name
}
