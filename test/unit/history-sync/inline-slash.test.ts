import { describe, expect, it } from 'vitest'
import { matchTrigger } from '../../../src/renderer/src/components/composer/trigger'

describe('slash menu mid-sentence', () => {
  it('I1 keeps the full command menu at the start of the message', () => {
    expect(matchTrigger('/fo')).toEqual({ kind: 'slash', query: 'fo' })
  })

  it('I2 opens a skill menu for a slash after a space mid-sentence', () => {
    expect(matchTrigger('hãy dùng /super-fr')).toEqual({ kind: 'slash', query: 'super-fr', inline: true })
    expect(matchTrigger('line one\n/opsx')).toEqual({ kind: 'slash', query: 'opsx', inline: true })
  })

  it('I3 ignores slashes inside words and later path segments', () => {
    expect(matchTrigger('and/or')).toBeNull()
    expect(matchTrigger('xem /usr/bin')).toBeNull()
    expect(matchTrigger('https://example.com')).toBeNull()
  })
})
