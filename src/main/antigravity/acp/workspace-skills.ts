// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { access, readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { EngineSkill } from '@shared/protocol'
import { frontmatterField, skillDescription } from '@shared/skill-frontmatter'

export const SKILL_ROOTS: readonly string[] = ['.agents/skills', '.agent/skills']

/** Global skill folders under the home directory, as Antigravity's docs list them (the CLI reads all four, the app the first). */
export const GLOBAL_SKILL_ROOTS: readonly string[] = ['.gemini/config/skills', '.gemini/antigravity-cli/skills', '.gemini/skills', '.gemini/antigravity/skills']

async function searchedFolders(cwd: string): Promise<string[]> {
  const folders: string[] = []
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    folders.push(dir)
    if (await access(join(dir, '.git')).then(() => true, () => false)) return folders
    if (dirname(dir) === dir) return [resolve(cwd)]
  }
}

async function skillAt(path: string, entry: string, scope: EngineSkill['scope']): Promise<EngineSkill | undefined> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined || frontmatterField(text, 'description') === undefined) return undefined
  const name = frontmatterField(text, 'name') || entry
  return { name, description: skillDescription(text), scope, path, enabled: true, readOnly: true }
}

async function skillsIn(dir: string, scope: EngineSkill['scope']): Promise<EngineSkill[]> {
  const entries = (await readdir(dir).catch((): string[] => [])).sort()
  const skills = await Promise.all(entries.map((entry) => skillAt(join(dir, entry, 'SKILL.md'), entry, scope)))
  return skills.filter((s) => s !== undefined)
}

export async function workspaceSkills(cwd: string, home: string = homedir()): Promise<EngineSkill[]> {
  const local = (await searchedFolders(cwd)).flatMap((folder) => SKILL_ROOTS.map((root) => join(folder, root)))
  const global = GLOBAL_SKILL_ROOTS.map((root) => join(home, root))
  const found = await Promise.all([...local.map((dir) => skillsIn(dir, 'repo')), ...global.map((dir) => skillsIn(dir, 'user'))])
  const byName = new Map<string, EngineSkill>()
  for (const skill of found.flat()) if (!byName.has(skill.name)) byName.set(skill.name, skill)
  return [...byName.values()]
}
