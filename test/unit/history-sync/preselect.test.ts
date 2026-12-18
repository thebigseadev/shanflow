import { describe, expect, it } from 'vitest'
import type { HistoryCandidate } from '@shared/protocol'
import { preselected, skippedOf } from '../../../src/renderer/src/components/history-sync/preselect'

const now = Date.UTC(2026, 11, 16)
const year = 365 * 24 * 60 * 60 * 1000
const c = (path: string, over: Partial<HistoryCandidate> = {}): HistoryCandidate => ({
  path,
  name: path,
  engines: ['claude'],
  sessionCount: 1,
  lastActiveAt: now,
  exists: true,
  alreadyAdded: false,
  ...over
})

describe('preselected', () => {
  const list = [c('/recent'), c('/old', { lastActiveAt: now - 2 * year }), c('/gone', { exists: false })]

  it('ticks every folder that still exists, however old', () => {
    expect([...preselected(list)]).toEqual(['/recent', '/old'])
  })

  it('reports existing folders the user unticked, never missing ones', () => {
    expect(skippedOf(list, new Set(['/recent']))).toEqual(['/old'])
    expect(skippedOf(list, preselected(list))).toEqual([])
  })
})
