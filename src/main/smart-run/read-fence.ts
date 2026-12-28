// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { resolve, sep } from 'path'
import { canonicalPath } from '../allowed-root'
import { onUnknownComputer } from '../platform/other-computer'

function namedPath(input: Record<string, unknown>): string | undefined {
  return [input.file_path, input.path].find(
    (v): v is string => typeof v === 'string' && !!v.trim()
  )
}

function within(rootAbs: string, target: string): boolean {
  if (onUnknownComputer(target, [rootAbs])) return false
  const abs = canonicalPath(resolve(rootAbs, target))
  const root = canonicalPath(rootAbs)
  return abs === root || abs.startsWith(root + sep)
}

function hasParentSegment(pattern: string): boolean {
  return pattern
    .split('/')
    .some((seg) =>
      seg
        .replace(/[{}]/g, '')
        .split(',')
        .some((alt) => alt.trim() === '..')
    )
}

function patternStaysInside(rootAbs: string, base: string, pattern: string): boolean {
  if (pattern.startsWith('/')) return within(rootAbs, pattern)
  if (hasParentSegment(pattern)) return false
  return within(base, pattern)
}

export function staysInside(root: string, input: Record<string, unknown>): boolean {
  const rootAbs = resolve(root)
  const named = namedPath(input)
  if (named !== undefined && !within(rootAbs, named)) return false

  const pattern = input.pattern
  if (typeof pattern === 'string' && pattern.trim()) {
    const base = named !== undefined ? resolve(rootAbs, named) : rootAbs
    if (!patternStaysInside(rootAbs, base, pattern)) return false
  }
  return true
}
