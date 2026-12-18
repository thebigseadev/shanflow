import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { searchFiles } from '../../../src/main/composer/composer-files'

const root = mkdtempSync(join(tmpdir(), 'at-walk-'))
mkdirSync(join(root, 'docs', 'specs'), { recursive: true })
writeFileSync(join(root, 'docs', 'specs', 'plan.md'), 'x')
writeFileSync(join(root, 'notes.txt'), 'x')
mkdirSync(join(root, 'zzz-big'))
for (let i = 0; i < 4100; i++) writeFileSync(join(root, 'zzz-big', `f${i}.txt`), '')
mkdirSync(join(root, 'aaa-late'))
writeFileSync(join(root, 'aaa-late', 'kept.md'), 'x')
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('@ in a folder that is not a git repo', () => {
  it('W1 lists folders and uses forward slashes on every platform', async () => {
    const find = async (q: string) => (await searchFiles(root, q)).map((r) => r.path)
    expect(await find('docs')).toContain('docs/')
    expect(await find('specs')).toContain('docs/specs/')
    expect(await find('kept')).toEqual(['aaa-late/kept.md'])
  })

  it('W2 keeps every top-level folder when the file cap is hit inside one of them', async () => {
    const paths = (await searchFiles(root, '')).map((r) => r.path)
    expect(paths).toContain('zzz-big/')
    expect(paths).toContain('aaa-late/')
    expect(paths).toContain('notes.txt')
  })
})
