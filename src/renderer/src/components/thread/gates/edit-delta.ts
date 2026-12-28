// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionRequest } from '@shared/protocol'
import { lineDiff, withoutLastBreak } from '@shared/line-diff'
import { EDIT_TOOLS } from './approval-copy'

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export function editDelta(request: PermissionRequest): { additions: number; deletions: number } | undefined {
  if (request.approvalKind === 'fileChange') {
    const files = request.files ?? []
    return {
      additions: files.reduce((n, f) => n + f.additions, 0),
      deletions: files.reduce((n, f) => n + f.deletions, 0)
    }
  }
  if (request.approvalKind !== undefined || !EDIT_TOOLS.has(request.toolName)) return undefined
  const input = (request.input ?? {}) as Record<string, unknown>
  const edits = Array.isArray(input.edits) ? (input.edits as Record<string, unknown>[]) : [input]
  const before = request.toolName === 'Write' ? '' : edits.map((e) => text(e.old_string)).join('\n')
  const after = request.toolName === 'Write' ? withoutLastBreak(text(input.content)) : edits.map((e) => text(e.new_string)).join('\n')
  return lineDiff(before, after)
}
