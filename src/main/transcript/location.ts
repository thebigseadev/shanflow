// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, readdirSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

export const claudeConfigDir = (): string => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')

export const projectsRoot = (): string => join(claudeConfigDir(), 'projects')

export function encodeProjectDir(projectPath: string): string {
  return projectPath.replace(/[^a-zA-Z0-9]/g, '-')
}

export function projectTranscriptsDir(projectPath: string): string {
  return join(projectsRoot(), encodeProjectDir(projectPath))
}

type FindMoved = (name: string) => string | undefined

export function transcriptPath(projectPath: string, agentSessionId: string, findMoved: FindMoved = movedTo): string {
  return join(transcriptDir(projectPath, agentSessionId, findMoved), `${agentSessionId}.jsonl`)
}

export function transcriptDir(projectPath: string, agentSessionId: string, findMoved: FindMoved = movedTo): string {
  const own = projectTranscriptsDir(projectPath)
  const name = `${agentSessionId}.jsonl`
  if (existsSync(join(own, name))) return own
  return findMoved(name) ?? own
}

function movedTo(name: string): string | undefined {
  return projectDirs().find((dir) => existsSync(join(dir, name)))
}

export function movedInOnePass(): FindMoved {
  let dirOf: Map<string, string> | undefined
  return (name) => (dirOf ??= dirsByName()).get(name)
}

function dirsByName(): Map<string, string> {
  const dirOf = new Map<string, string>()
  for (const dir of projectDirs()) for (const name of namesIn(dir)) if (!dirOf.has(name)) dirOf.set(name, dir)
  return dirOf
}

const projectDirs = (): string[] => namesIn(projectsRoot()).map((d) => join(projectsRoot(), d))

function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}
