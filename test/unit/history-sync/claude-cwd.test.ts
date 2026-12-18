import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claudeTranscriptCwd, CWD_HEAD_BYTES } from '../../../src/main/history/claude-cwd'
import { sandbox, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

const file = (name: string, body: string): string => {
  const p = join(sb.root, name)
  writeFileSync(p, body)
  return p
}

describe('claudeTranscriptCwd', () => {
  it('U1 skips leading lines without cwd and returns the first cwd', async () => {
    const p = file(
      'a.jsonl',
      [
        JSON.stringify({ type: 'queue-operation' }),
        JSON.stringify({ type: 'attachment' }),
        JSON.stringify({ type: 'user', cwd: 'D:\\Works' }),
        JSON.stringify({ type: 'user', cwd: 'D:\\Other' })
      ].join('\n')
    )
    expect(await claudeTranscriptCwd(p)).toBe('D:\\Works')
  })

  it('U2 returns undefined for an empty file', async () => {
    expect(await claudeTranscriptCwd(file('e.jsonl', ''))).toBeUndefined()
  })

  it('U3 ignores malformed lines', async () => {
    const p = file('m.jsonl', ['{not json', '{"type":"user","cwd":"/home/x/proj"}'].join('\n'))
    expect(await claudeTranscriptCwd(p)).toBe('/home/x/proj')
  })

  it('U4 does not read past the head limit', async () => {
    const filler = JSON.stringify({ type: 'attachment', pad: 'x'.repeat(CWD_HEAD_BYTES) })
    const p = file('big.jsonl', [filler, JSON.stringify({ cwd: '/late' })].join('\n'))
    expect(await claudeTranscriptCwd(p)).toBeUndefined()
  })

  it('U5 keeps unicode paths intact', async () => {
    const cwd = 'C:\\Users\\AnThanh\\Dự án'
    const p = file('u.jsonl', JSON.stringify({ type: 'user', cwd }))
    expect(await claudeTranscriptCwd(p)).toBe(cwd)
  })

  it('U6 returns undefined when the file cannot be read', async () => {
    expect(await claudeTranscriptCwd(join(sb.root, 'missing.jsonl'))).toBeUndefined()
    const p = file('locked.jsonl', JSON.stringify({ cwd: '/x' }))
    if (process.platform !== 'win32') {
      chmodSync(p, 0o000)
      expect(await claudeTranscriptCwd(p)).toBeUndefined()
    }
  })

  it('ignores a non-string or empty cwd', async () => {
    const p = file('n.jsonl', [JSON.stringify({ cwd: 42 }), JSON.stringify({ cwd: '' }), JSON.stringify({ cwd: '/ok' })].join('\n'))
    expect(await claudeTranscriptCwd(p)).toBe('/ok')
  })
})
