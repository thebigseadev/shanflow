// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { relativeTo, resolveViewerPath } from '../components/lib/viewerPath'
import { useRef, type ReactNode } from 'react'
import type { GitCommit, ViewerProject } from '@shared/protocol'
import { ListEdge, type ListStop } from '../components/lib/placement/ListStop'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { FileTreeBrowser } from './FileTreeBrowser'
import { FilesPick } from './FilesPick'
import { FilesRootLabel } from './FilesRootLabel'
import { useT } from '../i18n'
import { useListToggle } from '../components/lib/placement/ListToggle'

export function WindowSplit({
  project,
  stop,
  probe,
  openPath,
  onOpen,
  onCompare,
  onHistory,
  bar,
  children
}: {
  project: ViewerProject | null
  stop: ListStop
  probe: ReactNode
  openPath: string | null | undefined
  onOpen: (path: string) => void
  onCompare: (path: string, branch: string) => void
  onHistory?: ((path: string, commit: GitCommit) => void) | undefined
  bar: ReactNode
  children: ReactNode
}): React.JSX.Element {
  const t = useT()
  const treeRef = useRef<HTMLElement>(null)
  const column = stop.beside || openPath == null
  const tree = (p: ViewerProject): ReactNode => (
    <div className="fv-rail glx-tree">
      <FileTreeBrowser
        root={p.path}
        selectedPath={openPath ? relativeTo(p.path, openPath) : undefined}
        onSelect={(rel) => onOpen(resolveViewerPath(p.path, rel))}
        onCompare={(rel, branch) => onCompare(resolveViewerPath(p.path, rel), branch)}
        onHistory={onHistory && ((rel, c) => onHistory(resolveViewerPath(p.path, rel), c))}
      />
    </div>
  )
  const lt = useListToggle({
    itemKey: openPath,
    beside: stop.beside,
    onColumn: stop.wide ? stop.toggle : undefined,
    list: { items: '.ffile', current: '.ffile.cur', width: stop.list, body: () => project && tree(project) },
  })
  const toggle = <span className="no-drag">{lt.toggle}</span>
  return (
    <div className="fv-split-row">
      {project && column && (
        <aside ref={treeRef} className="fv-tree-col" style={{ width: stop.list.css }} aria-label={t('files.tree.projectLabel', { name: project.name })}>
          <div className="fv-top fv-top-tree drag">
            {openPath != null && toggle}
            <span className="fvr-title">{t('files.title')}</span>
            <FilesRootLabel name={project.name} path={project.path} worktree={project.worktree} />
          </div>
          <ErrorBoundary>{tree(project)}</ErrorBoundary>
          <ListEdge list={stop.list} box={() => treeRef.current} />
        </aside>
      )}
      <div className="fv-col">
        <div className="fv-top fv-top-read drag">
          {project && !column && toggle}
          {bar}
        </div>
        <ErrorBoundary of={openPath}>{children}</ErrorBoundary>
        {lt.slide}
        {project && openPath == null && <FilesPick />}
      </div>
      {probe}
    </div>
  )
}
