import { describe, expect, it } from 'vitest'
import { hookText } from '../../../src/main/agent/turn/note-mapper'

describe('hook output shown on the hook card', () => {
  it('H1 hides an empty JSON reply', () => {
    expect(hookText({ stdout: '{}\r\n' })).toBe('')
    expect(hookText({ stdout: '  [ ]\n' })).toBe('')
    expect(hookText({ output: '', stdout: '\n' })).toBe('')
  })

  it('H2 keeps real output', () => {
    expect(hookText({ stdout: '{"decision":"block"}' })).toBe('{"decision":"block"}')
    expect(hookText({ output: 'lint passed', stdout: '{}' })).toBe('lint passed')
  })
})
