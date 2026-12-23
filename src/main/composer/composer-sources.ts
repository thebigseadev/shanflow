// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { join } from 'path'
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import type { PaletteItem, SlashCommand } from '@shared/protocol'
import { frontmatterField, skillDescription } from '@shared/skill-frontmatter'

const BUILTIN: SlashCommand[] = [
  { name: 'init', description: 'Create or update CLAUDE.md', source: 'builtin' },
  { name: 'review', description: 'Review the pending changes', source: 'builtin' }
]

function readCommandsFrom(dir: string, source: 'project' | 'user'): SlashCommand[] {
  if (!existsSync(dir)) return []
  const out: SlashCommand[] = []
  let entries: string[]
  try {
    entries = readdirSync(dir).filter((f) => f.endsWith('.md'))
  } catch {
    return []
  }
  for (const file of entries) {
    const name = file.replace(/\.md$/, '')
    let description = ''
    try {
      const text = readFileSync(join(dir, file), 'utf8')
      description = descriptionFromMarkdown(text)
    } catch {
    }
    out.push({ name, description: description || `${source} command`, source })
  }
  return out
}

function descriptionFromMarkdown(text: string): string {
  const described = frontmatterField(text, 'description')
  if (described !== undefined) return described
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (t && !t.startsWith('#') && !t.startsWith('---')) return t.slice(0, 100)
  }
  return ''
}

export function listCommands(projectPath: string): SlashCommand[] {
  const seen = new Set<string>()
  const all = [
    ...readCommandsFrom(join(projectPath, '.claude', 'commands'), 'project'),
    ...readCommandsFrom(join(homedir(), '.claude', 'commands'), 'user'),
    ...BUILTIN
  ]
  const result: SlashCommand[] = []
  for (const c of all) {
    if (seen.has(c.name)) continue
    seen.add(c.name)
    result.push(c)
  }
  return result.sort((a, b) => a.name.localeCompare(b.name))
}

function frontmatter(file: string, fallbackName: string): { name: string; description: string } {
  let text = ''
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { name: fallbackName, description: '' }
  }
  return { name: frontmatterField(text, 'name') ?? fallbackName, description: skillDescription(text) }
}

function readSkills(dir: string, source: 'project' | 'user'): PaletteItem[] {
  if (!existsSync(dir)) return []
  const out: PaletteItem[] = []
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  for (const entry of entries) {
    const skillFile = join(dir, entry, 'SKILL.md')
    try {
      if (!statSync(join(dir, entry)).isDirectory() || !existsSync(skillFile)) continue
    } catch {
      continue
    }
    const fm = frontmatter(skillFile, entry)
    out.push({ kind: 'skill', name: fm.name, description: fm.description, source })
  }
  return out
}

function readAgents(dir: string, source: 'project' | 'user'): PaletteItem[] {
  if (!existsSync(dir)) return []
  let entries: string[]
  try {
    entries = readdirSync(dir).filter((f) => f.endsWith('.md'))
  } catch {
    return []
  }
  return entries.map((f) => {
    const fm = frontmatter(join(dir, f), f.replace(/\.md$/, ''))
    return { kind: 'agent' as const, name: fm.name, description: fm.description, source }
  })
}

export function skillNames(projectPath: string): Set<string> {
  const skills = [
    ...readSkills(join(projectPath, '.claude', 'skills'), 'project'),
    ...readSkills(join(homedir(), '.claude', 'skills'), 'user')
  ]
  return new Set(skills.map((s) => s.name))
}

export function userSkills(): PaletteItem[] {
  return readSkills(join(homedir(), '.claude', 'skills'), 'user')
}

export function listPalette(projectPath: string): PaletteItem[] {
  const home = homedir()
  const commands: PaletteItem[] = listCommands(projectPath).map((c) => ({
    kind: 'command',
    name: c.name,
    description: c.description,
    source: c.source ?? 'builtin'
  }))
  const skills = [
    ...readSkills(join(projectPath, '.claude', 'skills'), 'project'),
    ...readSkills(join(home, '.claude', 'skills'), 'user')
  ]
  const agents = [
    ...readAgents(join(projectPath, '.claude', 'agents'), 'project'),
    ...readAgents(join(home, '.claude', 'agents'), 'user')
  ]
  const dedupe = (items: PaletteItem[]) => {
    const seen = new Set<string>()
    return items.filter((i) => (seen.has(i.name) ? false : seen.add(i.name)))
  }
  return [
    ...commands,
    ...dedupe(skills).sort((a, b) => a.name.localeCompare(b.name)),
    ...dedupe(agents).sort((a, b) => a.name.localeCompare(b.name))
  ]
}
