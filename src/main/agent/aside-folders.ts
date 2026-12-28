// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { onUnknownComputer } from '../platform/other-computer'

export interface FileRead {
  label: string
  target: string
}

export type FileCheck = { read: FileRead } | { outside: string } | null

const GLOB_MAGIC = /[*?[\]{}()!]/

function real(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    return parent === path ? path : join(real(parent), basename(path))
  }
}

function absolute(cwd: string, path: string): string | null {
  if (path === '~' || path.startsWith('~/') || path.startsWith('~\\')) return join(homedir(), path.slice(1))
  if (path.startsWith('~')) return null
  return resolve(cwd, path)
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

export class AsideFolders {
  private readonly roots: string[]

  public constructor(
    private readonly cwd: string,
    dirs: readonly string[] = []
  ) {
    this.roots = [cwd, ...dirs].map(real)
  }

  public check(tool: string, input: Record<string, unknown>): FileCheck {
    switch (tool) {
      case 'Read':
        return this.file(text(input.file_path))
      case 'NotebookRead':
        return this.file(text(input.notebook_path))
      case 'LS':
        return this.search(text(input.path) ?? '.', text(input.path) ?? '.')
      case 'Grep':
        return this.search(text(input.path) ?? '.', text(input.pattern) ?? '')
      case 'Glob':
        return this.glob(text(input.path) ?? '.', text(input.pattern) ?? '')
      default:
        return null
    }
  }

  private file(path: string | undefined): FileCheck {
    if (path === undefined) return { outside: '(no path)' }
    const target = absolute(this.cwd, path)
    if (!target || !this.inside(target)) return { outside: path }
    return { read: { label: basename(target), target } }
  }

  private search(path: string, label: string): FileCheck {
    const target = absolute(this.cwd, path)
    if (!target || !this.inside(target)) return { outside: path }
    return { read: { label, target } }
  }

  private glob(path: string, pattern: string): FileCheck {
    const found = this.search(path, pattern)
    if (!found || !('read' in found)) return found
    if (pattern.includes('..')) return { outside: pattern }
    const parts = pattern.split(/[\\/]/)
    const wild = parts.findIndex((p) => GLOB_MAGIC.test(p))
    const fixed = wild < 0 ? parts : parts.slice(0, wild)
    const head = absolute(found.read.target, fixed.length === 0 ? '.' : `${fixed.join('/')}/`)
    return head && this.inside(head) ? found : { outside: pattern }
  }

  private inside(path: string): boolean {
    if (onUnknownComputer(path, this.roots)) return false
    const at = real(path)
    return this.roots.some((root) => {
      const rel = relative(root, at)
      return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
    })
  }
}
