import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workspaceSkills } from '../../../src/main/antigravity/acp/workspace-skills'
import { makeFolder, sandbox, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

function skill(root: string, name: string, description: string): void {
  mkdirSync(join(root, name), { recursive: true })
  writeFileSync(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\nBody\n`)
}

describe('Antigravity skills in the slash menu', () => {
  it('G1 lists the global skill folders Antigravity reads, after the workspace ones', async () => {
    const home = join(sb.root, 'home')
    const project = makeFolder(sb, 'project')
    mkdirSync(join(project, '.git'))
    skill(join(project, '.agents', 'skills'), 'shared-name', 'from the workspace')
    skill(join(home, '.gemini', 'config', 'skills'), 'shared-name', 'from config')
    skill(join(home, '.gemini', 'config', 'skills'), 'config-skill', 'global for app and CLI')
    skill(join(home, '.gemini', 'skills'), 'cli-skill', 'global for the CLI')
    skill(join(home, '.gemini', 'antigravity-cli', 'skills'), 'agy-cli-skill', 'global for the CLI')
    skill(join(home, '.gemini', 'antigravity', 'skills'), 'legacy-skill', 'legacy global')
    skill(join(home, '.claude', 'skills'), 'claude-only', 'not read by Antigravity')

    const found = await workspaceSkills(project, home)

    expect(found.map((s) => s.name).sort()).toEqual(['agy-cli-skill', 'cli-skill', 'config-skill', 'legacy-skill', 'shared-name'])
    expect(found.find((s) => s.name === 'shared-name')).toMatchObject({ description: 'from the workspace', scope: 'repo' })
    expect(found.find((s) => s.name === 'config-skill')).toMatchObject({ scope: 'user' })
  })
})

describe('skill frontmatter', () => {
  it('G2 reads SKILL.md files saved with Windows line endings', async () => {
    const { frontmatterField, skillDescription } = await import('../../../src/shared/skill-frontmatter')
    const text = '---\r\nname: crlf-skill\r\ndescription: "Use it when: testing. More text"\r\n---\r\nBody\r\n'
    expect(frontmatterField(text, 'name')).toBe('crlf-skill')
    expect(skillDescription(text)).toBe('Use it when: testing')
  })
})
