import { describe, expect, it } from 'vitest'
import { forkReport, forksOf } from '../../../src/shared/fork-report'
import type { HistoryItem, Session } from '../../../src/shared/protocol'

const words = { header: 'Results from the fork', you: 'User', agent: 'Claude', dropped: (n: number) => `(${n} left out)` }

const carried: HistoryItem = { kind: 'carried', from: 'antigravity', entries: [{ kind: 'prompt', text: 'old question' }] }

describe('sending a fork’s results back', () => {
  it('R1 packs only the turns after the carry', () => {
    const items: HistoryItem[] = [
      { kind: 'user', text: 'before carry' },
      { kind: 'assistant', text: 'old answer' },
      carried,
      { kind: 'user', text: 'measure the servers' },
      { kind: 'thinking', text: 'hidden' },
      { kind: 'assistant', text: 'VM A has 24 GB.' },
      { kind: 'assistant', text: 'VM B has 24 GB.' },
      { kind: 'user', text: 'unanswered' }
    ]
    expect(forkReport(items, words)).toBe('Results from the fork\n\nUser: measure the servers\nClaude: VM A has 24 GB.\n\nVM B has 24 GB.')
  })

  it('R2 sends nothing when the fork has no new reply', () => {
    expect(forkReport([carried], words)).toBeUndefined()
    expect(forkReport([carried, { kind: 'user', text: 'alo' }], words)).toBeUndefined()
  })

  it('R3 drops the oldest exchanges past the size cap', () => {
    const items: HistoryItem[] = [carried]
    for (let i = 1; i <= 5; i++) items.push({ kind: 'user', text: `q${i}` }, { kind: 'assistant', text: 'x'.repeat(100) })
    const report = forkReport(items, words, 400)!
    expect(report.length).toBeLessThanOrEqual(400 + 30)
    expect(report).toContain('left out)')
    expect(report).toContain('q5')
    expect(report).not.toContain('q1\n')
  })

  it('R4 lists the forks of a session, newest activity first', () => {
    const base = { projectId: 'p', projectPath: '/p', status: 'idle', createdAt: 0, archived: false } as unknown as Session
    const from = (id: string, at: number, src?: string, archived = false): Session =>
      ({ ...base, id, title: id, lastActiveAt: at, archived, ...(src ? { carried: { engine: 'antigravity', sessionId: src, title: 's', turns: 1, summary: false, omitted: 0 } } : {}) }) as Session
    const list = [from('a', 1, 'src'), from('b', 5, 'src'), from('c', 9, 'other'), from('d', 7, 'src', true), from('src', 2)]
    expect(forksOf(list, 'src').map((s) => s.id)).toEqual(['b', 'a'])
  })
})
