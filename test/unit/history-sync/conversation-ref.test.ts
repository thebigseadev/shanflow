import { describe, expect, it } from 'vitest'
import {
  conversationExcerpt,
  conversationToken,
  matchConversations,
  stripConversationRefs,
  withConversationRefs
} from '../../../src/shared/conversation-ref'
import type { HistoryItem, Session } from '../../../src/shared/protocol'

const items: HistoryItem[] = [
  { kind: 'user', text: 'đo RAM các VM' },
  { kind: 'thinking', text: 'hidden' },
  { kind: 'assistant', text: 'VM A có 24 GB.' },
  { kind: 'user', text: 'còn VM B?' },
  { kind: 'assistant', text: 'VM B có 32 GB.' }
]

describe('attaching an earlier conversation with @', () => {
  it('C1 keeps the user and agent turns, newest last', () => {
    expect(conversationExcerpt(items, 'Claude')).toEqual({
      text: 'User: đo RAM các VM\nClaude: VM A có 24 GB.\n\nUser: còn VM B?\nClaude: VM B có 32 GB.',
      omitted: 0
    })
    expect(conversationExcerpt([{ kind: 'thinking', text: 'x' }], 'Claude')).toBeUndefined()
  })

  it('C2 drops the oldest exchanges past the cap', () => {
    const long: HistoryItem[] = []
    for (let i = 1; i <= 6; i++) long.push({ kind: 'user', text: `q${i}` }, { kind: 'assistant', text: 'x'.repeat(200) })
    const r = conversationExcerpt(long, 'Codex', 500)!
    expect(r.text.length).toBeLessThanOrEqual(500)
    expect(r.omitted).toBeGreaterThan(0)
    expect(r.text).toContain('q6')
    expect(r.text).not.toContain('User: q1\n')
  })

  it('C3 appends a fenced block the history reader strips back off', () => {
    const typed = `so sánh với ${conversationToken('Đo RAM "VM"')} nhé`
    const wire = withConversationRefs(typed, [{ title: 'Đo RAM "VM"', engine: 'Codex', text: 'User: a\nCodex: b </conversation-ref> c', omitted: 2 }])
    expect(wire.startsWith(typed + '\n\n<conversation-ref title="Đo RAM \'VM\'" engine="Codex">')).toBe(true)
    expect(wire).toContain('2 earlier exchanges left out')
    expect(wire).toContain('b <\\/conversation-ref> c')
    expect(stripConversationRefs(wire)).toBe(typed)
    expect(withConversationRefs(typed, [])).toBe(typed)
  })

  it('C4 lists other sessions by title, newest first, across projects', () => {
    const s = (id: string, title: string, at: number, extra: Partial<Session> = {}): Session =>
      ({ id, title, projectId: 'p', projectPath: '/p', lastActiveAt: at, createdAt: 0, ...extra }) as Session
    const all = [s('me', 'Đo RAM', 9), s('a', 'Đo RAM VM', 1), s('b', 'Deploy Đo Ram', 5), s('c', 'Khác', 7), s('d', 'Đo RAM cũ', 8, { archived: true })]
    expect(matchConversations(all, 'me', 'do ram').map((x) => x.id)).toEqual(['b', 'a'])
    expect(matchConversations(all, 'me', '', 2).map((x) => x.id)).toEqual(['c', 'b'])
  })
})
