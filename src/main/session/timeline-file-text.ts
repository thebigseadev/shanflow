// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { resolve } from 'path'
import { ownRoot, type TimelineFileText } from '@shared/protocol'
import { netDiff, textLines, undoEdit } from '../changes/point-text'
import type { Ports } from '../ports'

type TextPorts = Pick<Ports, 'sessionStore' | 'projectStore' | 'timeline' | 'changes'>

export async function fileAtPoint(
  ports: TextPorts,
  sessionId: string,
  pointId: string,
  path: string
): Promise<TimelineFileText | null> {
  const projectId = ports.sessionStore.getSession(sessionId)?.projectId
  const project = projectId && ports.projectStore.getProject(projectId)
  if (!project) return null
  const roots = new Map<string, string>()
  const rootOf = (by: string): string => {
    const session = ports.sessionStore.getSession(by)
    const root = session ? ownRoot(session) : project.path
    roots.set(by, root)
    return root
  }
  const locate = (by: string, file: string): string => resolve(roots.get(by) ?? rootOf(by), file)
  const points = ports.timeline.list(projectId)
  const from = points.findIndex((p) => p.pointId === pointId)
  if (from < 0) return null
  const target = locate(points[from]!.sessionId, path)
  const touching = points.slice(from).flatMap((p) => {
    const file = p.files.find((f) => locate(p.sessionId, f.path) === target)
    return file ? [{ pointId: p.pointId, path: file.path }] : []
  })

  let after = textLines((await ports.changes.currentText(target)) ?? '')
  for (const at of touching.reverse()) {
    const edit = ports.timeline.find(projectId, at.pointId)?.files.find((f) => f.path === at.path)
    const before = edit && undoEdit(after, edit)
    if (!before) return null
    if (at.pointId === pointId) return { text: after.join('\n'), hunks: netDiff(before, edit) }
    after = before
  }
  return null
}
