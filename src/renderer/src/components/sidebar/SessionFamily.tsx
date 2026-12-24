// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo } from 'react'
import type { Session } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import type { RowNest } from './FamilyMarks'
import { SessionRow, type Reorder, type RowDnd } from './SessionRow'

interface FamilyProps {
  session: Session
  kids: readonly Session[]
  dnd: RowDnd
  dropClass: Reorder['dropClass']
  level: number
  mixed: boolean
  activeId: string | null
  folded: boolean
  project?: string | undefined
}

const sameKids = (a: readonly Session[], b: readonly Session[]): boolean =>
  a.length === b.length && a.every((k, i) => k === b[i])

const sameFamily = (a: FamilyProps, b: FamilyProps): boolean =>
  a.session === b.session &&
  a.dnd === b.dnd &&
  a.dropClass === b.dropClass &&
  a.level === b.level &&
  a.mixed === b.mixed &&
  a.activeId === b.activeId &&
  a.folded === b.folded &&
  a.project === b.project &&
  sameKids(a.kids, b.kids)

export const SessionFamily = memo(function SessionFamily({ session, kids, dnd, dropClass, level, mixed, activeId, folded, project }: FamilyProps) {
  const engineOf = (s: Session) => (mixed ? sessionEngine(s) : undefined)
  const parent: RowNest | undefined = kids.length > 0 ? { role: 'parent', kids, folded } : undefined
  const lineBelowKids = !!parent && !folded && dropClass === ' drop-after'
  const reorder: Reorder = {
    manual: dnd.manual,
    dropClass: lineBelowKids ? '' : dropClass,
    onDragStart: () => dnd.start(session),
    onDragOver: (e) => dnd.over(e, session),
    onDrop: (e) => dnd.drop(e, session),
    onDragEnd: dnd.end
  }
  const kidReorder = (last: boolean): Reorder => ({
    ...reorder,
    dropClass: last && lineBelowKids ? dropClass : '',
    onDragStart: () => {},
    onDragOver: (e) => dnd.over(e, session, true)
  })

  return (
    <>
      <SessionRow session={session} active={activeId === session.id} reorder={reorder} engine={engineOf(session)} nest={parent} level={level} project={project} />
      {parent &&
        !folded &&
        kids.map((kid, i) => (
          <SessionRow
            key={kid.id}
            session={kid}
            active={activeId === kid.id}
            reorder={kidReorder(i === kids.length - 1)}
            engine={engineOf(kid)}
            nest={{ role: 'child', parent: session, last: i === kids.length - 1 }}
            level={level + 1}
          />
        ))}
    </>
  )
}, sameFamily)
