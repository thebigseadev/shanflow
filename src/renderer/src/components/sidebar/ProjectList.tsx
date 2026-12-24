// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Project } from '@shared/protocol'
import { useStore } from '../../store'
import { useT } from '../../i18n'
import { ProjectRow } from './ProjectRow'
import { useProjectDnD } from './useProjectDnD'

export function ProjectList({ projects, filter, noMatch }: { projects: Project[]; filter: string; noMatch: boolean }) {
  const manual = useStore((s) => s.sessionSort === 'none')
  const { moving, markOf, onDragStart } = useProjectDnD(projects.map((p) => p.id))
  const movable = !filter && projects.length > 1
  const t = useT()
  return (
    <>
      <div
        className={`projects${manual ? ' manual' : ''}${moving ? ' moving' : ''}`}
        role="tree"
        aria-label={t('chrome.palette.scope.sessions')}
        onDragStart={onDragStart}
      >
        {noMatch && <p className="side-none">{t('chrome.recent.noMatch')}</p>}
        {projects.map((p) => (
          <div key={p.id} className={`proj-seat${markOf(p.id)}`} role="none">
            <ProjectRow project={p} filter={filter} movable={movable} />
          </div>
        ))}
      </div>
      <div className="proj-room" />
    </>
  )
}
