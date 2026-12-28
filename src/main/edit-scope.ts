// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { isSharePath } from '@shared/share-path'
import { namesGit } from './delete-paths'
import { exists, holds, holdsAnyCase, realOf } from './red-scope'

const names = (text: string): ReadonlySet<string> => new Set(text.split(/\s+/))

const FOLDERS = names('.vscode .idea .husky .cargo .devcontainer .yarn .mvn .claude .codex .gemini .agents .agent _agents _agent')
const FILES = names(`.gitconfig .gitmodules .bashrc .bash_profile .bash_login .bash_aliases .bash_logout .zshrc .zprofile .zshenv
  .zlogin .zlogout .profile .envrc .npmrc .yarnrc .yarnrc.yml .pnp.cjs .pnp.loader.mjs .pnpmfile.cjs bunfig.toml .bunfig.toml
  .bazelrc .bazelversion .bazeliskrc .pre-commit-config.yaml lefthook.yml lefthook.yaml .lefthook.yml .lefthook.yaml
  gradle-wrapper.properties maven-wrapper.properties .devcontainer.json .ripgreprc pyrightconfig.json .mcp.json .claude.json`)
const WORKTREE = /^\.claude\/worktrees\/[^/]+\/(?=.)/

const asDiskReadsIt = (part: string): string => part.replace(/:.*$/, '').replace(/[. ]+$/, '')

export function isProtectedPath(inside: string): boolean {
  const path = inside.normalize('NFKC').toLowerCase().split(/[\\/]/).map(asDiskReadsIt).filter(Boolean).join('/')
  const parts = path.replace(WORKTREE, '').split('/')
  const inGitConfig = parts.some((part, i) => part === '.config' && parts[i + 1] === 'git')
  return inGitConfig || parts.some((part) => namesGit(part) || FOLDERS.has(part)) || FILES.has(parts.at(-1)!)
}

const isClear = (path: string): boolean =>
  isAbsolute(path) && !isSharePath(path) && path === path.trim() && !path.split(/[\\/]/).includes('..')

function landsAt(path: string): string | undefined {
  const there = exists(path)
  if (there) return realOf(path)
  const parent = dirname(path)
  if (there === undefined || parent === path) return undefined
  const above = landsAt(parent)
  return above && join(above, basename(path))
}

export function isEditInside(path: string, root: string): boolean {
  const [at, realRoot, home] = [isClear(path) ? landsAt(path) : undefined, realOf(root), homedir()]
  if (!at || !realRoot || holdsAnyCase(realRoot, realOf(home) ?? home) || !holds(realRoot, at)) return false
  const named = [root, realRoot].find((r) => holdsAnyCase(r, path))
  return named !== undefined && !isProtectedPath(path.slice(named.length)) && !isProtectedPath(at.slice(realRoot.length))
}

export const placeOf = (path: string): string | undefined => (isClear(path) ? landsAt(path) : undefined)

export const sameFile = (path: string): string | undefined => (isClear(path) ? landsAt(path) : path || undefined)
