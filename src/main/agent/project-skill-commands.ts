// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface SkillCommands {
  hooks: boolean
  shellLines: boolean
}

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/
const SHELL_LINE = /!`[^`]|^```!/m

const namesIn = (dir: string, recursive = false): Promise<string[]> => readdir(dir, { recursive }).catch(() => [])

async function skillTexts(dir: string): Promise<string[]> {
  const [skills, commands] = [join(dir, '.claude', 'skills'), join(dir, '.claude', 'commands')]
  const files = [
    ...(await namesIn(skills)).map((name) => join(skills, name, 'SKILL.md')),
    ...(await namesIn(commands, true)).filter((name) => name.endsWith('.md')).map((name) => join(commands, name))
  ]
  return Promise.all(files.map((file) => readFile(file, 'utf8').catch(() => '')))
}

export async function skillCommandsIn(dirs: string[]): Promise<SkillCommands> {
  const texts = (await Promise.all(dirs.map(skillTexts))).flat()
  return {
    hooks: texts.some((text) => /^hooks:/m.test(FRONTMATTER.exec(text)?.[1] ?? '')),
    shellLines: texts.some((text) => SHELL_LINE.test(text))
  }
}
