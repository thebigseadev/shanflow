import { describe, expect, it } from 'vitest'
import { forkChoices, pickRuns } from '../../../src/renderer/src/components/composer/slash-pick'

describe('forking into another engine', () => {
  it('E1 picking /fork from the menu waits for the engine instead of forking the same one', () => {
    const fork = { run: () => undefined, argumentHint: '[claude|codex|antigravity]', pickCompletes: true }
    expect(pickRuns(fork)).toBe(false)
    expect(pickRuns({ run: () => undefined })).toBe(true)
    expect(pickRuns({ run: () => undefined, argumentHint: '[name]' })).toBe(true)
    expect(pickRuns({ run: () => undefined, argumentHint: '[name]' }, true)).toBe(false)
    expect(pickRuns(undefined)).toBe(false)
  })

  it('E2 lists the other engines before the current one in the fork menu', () => {
    expect(forkChoices('antigravity', ['claude', 'codex'])).toEqual(['claude', 'codex', 'antigravity'])
  })
})
