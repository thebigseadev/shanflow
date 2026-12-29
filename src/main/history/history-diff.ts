// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, dirname, isAbsolute, relative } from 'path'
import type { FileChange } from '@shared/protocol'
import { lineDiff, withoutLastBreak } from '@shared/line-diff'

function normalizePath(raw: string, cwd?: string): string {
  return cwd && isAbsolute(raw) ? relative(cwd, raw) : raw
}

export function diffFromToolUse(
  name: string,
  input: Record<string, unknown> | undefined,
  cwd?: string
): FileChange | undefined {
  if (!input) return undefined
  const raw = input.file_path ?? input.path
  if (typeof raw !== 'string') return undefined
  const path = normalizePath(raw, cwd)

  let oldStr = ''
  let newStr = ''
  let changeType: FileChange['changeType'] = 'M'
  if (name === 'Write') {
    newStr = typeof input.content === 'string' ? withoutLastBreak(input.content) : ''
    changeType = 'A'
  } else if (name === 'Edit') {
    oldStr = String(input.old_string ?? '')
    newStr = String(input.new_string ?? '')
  } else if (name === 'MultiEdit' && Array.isArray(input.edits)) {
    const edits = input.edits as Array<{ old_string?: string; new_string?: string }>
    oldStr = edits.map((e) => e.old_string ?? '').join('\n')
    newStr = edits.map((e) => e.new_string ?? '').join('\n')
  } else {
    return undefined
  }

  const { hunks, additions, deletions, truncated } = lineDiff(oldStr, newStr)
  if (!hunks.length) return undefined
  const dir = dirname(path) === '.' ? '' : dirname(path)
  return {
    path,
    fileName: basename(path),
    dir: dir ? dir + '/' : '',
    changeType,
    additions,
    deletions,
    ...(truncated ? { truncated } : {}),
    hunks
  }
}
