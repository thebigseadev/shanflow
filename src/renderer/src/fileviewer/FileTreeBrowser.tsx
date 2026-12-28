// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { GitCommit } from '@shared/protocol'
import { FilterField } from '../components/lib/FilterField'
import { isComposing } from '../components/lib/keyboard'
import { trace } from '../components/lib/trace'
import { FileTree } from './FileTree'
import { filterFromPaths, type TreeFilterResult } from './treeFilter'
import { useFileTree } from './useFileTree'
import { useT } from '../i18n'

const log = trace('fileviewer')

function viewKey(root: string): string {
  return `fileTreeView.${root}`
}

function readView(root: string | undefined): 'folder' | 'flat' {
  if (!root) return 'folder'
  try {
    const view = localStorage.getItem(viewKey(root))
    return view === 'flat' ? 'flat' : 'folder'
  } catch {
    return 'folder'
  }
}

const FolderGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 4.6h4l1.4 1.6H14v7.2H2z" />
  </svg>
)
const FlatGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" strokeWidth="1.5" strokeLinecap="round">
    <path d="M2.7 4.5h10.6M2.7 8h10.6M2.7 11.5h10.6" />
  </svg>
)
const FilterGlyph = (): React.JSX.Element => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="7" cy="7" r="4.3" />
    <path d="M10.2 10.2 14 14" />
  </svg>
)
const CollapseGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 3l4 3 4-3M4 13l4-3 4 3" />
  </svg>
)
const ExpandGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 6l4-3 4 3M4 10l4 3 4-3" />
  </svg>
)

function useTreeFind(root: string | undefined) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const btn = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (open || !refocus.current) return
    refocus.current = false
    btn.current?.focus()
  }, [open])

  const [filter, setFilter] = useState<TreeFilterResult | null>(null)
  useEffect(() => {
    if (!open || !root || query.trim().length < 2) {
      setFilter(null)
      return
    }
    let cancelled = false
    const t = setTimeout(() => {
      window.api
        .filterRootFiles(root, query)
        .then((paths) => !cancelled && setFilter(filterFromPaths(paths)))
        .catch(() => !cancelled && setFilter({ dirs: new Set(), files: new Set(), any: false }))
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [open, root, query])

  const openField = (): void => {
    log('tree.filter', { open: true })
    setOpen(true)
  }
  const close = (returnFocus: boolean): void => {
    log('tree.filter', { open: false })
    refocus.current = returnFocus
    setQuery('')
    setOpen(false)
  }
  return { open, query, setQuery, filter, btn, openField, close }
}

function useIsGit(root: string | undefined): boolean {
  const [git, setGit] = useState(false)
  useEffect(() => {
    setGit(false)
    if (!root) return
    let live = true
    window.api
      .listBranchesAt(`${root}/.`)
      .then((b) => live && setGit(b.length > 0))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [root])
  return git
}

export function FileTreeBrowser({
  root,
  selectedPath,
  revealDir,
  onSelect,
  onCompare,
  onHistory
}: {
  root: string | undefined
  selectedPath?: string | undefined
  revealDir?: { rel: string } | null | undefined
  onSelect: (path: string) => void
  onCompare?: ((path: string, branch: string) => void) | undefined
  onHistory?: ((path: string, commit: GitCommit) => void) | undefined
}): React.JSX.Element {
  const t = useT()
  const git = useIsGit(root)
  const [view, setView] = useState<'folder' | 'flat'>(() => readView(root))

  useEffect(() => {
    if (root) setView(readView(root))
  }, [root])

  useEffect(() => {
    if (root) localStorage.setItem(viewKey(root), view)
  }, [root, view])

  const [selectedDir, setSelectedDir] = useState<string | undefined>(undefined)
  useEffect(() => setSelectedDir(undefined), [root, selectedPath])
  const [ignoreError, setIgnoreError] = useState('')
  useEffect(() => setIgnoreError(''), [root, selectedPath])
  const pickFile = (path: string): void => {
    setSelectedDir(undefined)
    onSelect(path)
  }

  const find = useTreeFind(root)
  const { filter } = find
  const tree = useFileTree(root, selectedPath, filter?.dirs, selectedDir)
  const { expandTo } = tree
  useEffect(() => {
    if (!revealDir) return
    setSelectedDir(revealDir.rel)
    expandTo(revealDir.rel)
  }, [revealDir, expandTo])
  const allCollapsed = tree.expanded.size === 0

  const pickView = (v: 'folder' | 'flat'): void => {
    log('tree.view', { view: v })
    setView(v)
  }
  const ignorePath = (path: string): void => {
    if (!root) return
    setIgnoreError('')
    window.api
      .ignoreRootFiles(root, [path])
      .then(() => tree.refresh())
      .catch((e: Error) => setIgnoreError(t('chrome.vcs.ignoreFailed', { message: e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') })))
  }

  return (
    <>
      <div className="fvr-controls">
        <div className="seg fvr-view" role="group" aria-label={t('files.tree.viewMode')}>
          <button
            className={view === 'folder' ? 'active' : ''}
            aria-pressed={view === 'folder'}
            data-tip={t('files.tree.folderView')}
            aria-label={t('files.tree.folderView')}
            onClick={() => pickView('folder')}
          >
            <FolderGlyph />
          </button>
          <button
            className={view === 'flat' ? 'active' : ''}
            aria-pressed={view === 'flat'}
            data-tip={t('files.tree.flatView')}
            aria-label={t('files.tree.flatView')}
            onClick={() => pickView('flat')}
          >
            <FlatGlyph />
          </button>
        </div>
        {find.open ? (
          <FilterField
            icon
            className="fvr-filter"
            value={find.query}
            placeholder={t('files.tree.filter.placeholder')}
            aria-label={t('files.tree.filter.label')}
            autoFocus
            onChange={(e) => find.setQuery(e.target.value)}
            onClear={() => find.close(true)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || isComposing(e)) return
              e.preventDefault()
              e.stopPropagation()
              find.close(true)
            }}
            onBlur={() => !find.query.trim() && find.close(false)}
          />
        ) : (
          <div className="fvr-tools">
            <button
              ref={find.btn}
              className="fvr-icon fvr-filter-btn"
              data-tip={t('files.tree.filter.tip')}
              aria-label={t('files.tree.filter.label')}
              onClick={find.openField}
            >
              <FilterGlyph />
            </button>
            {}
            {view === 'folder' && (
              <>
                <button
                  className="fvr-icon fvr-collapse"
                  data-tip={t('files.tree.collapse')}
                  aria-label={t('files.tree.collapse')}
                  disabled={allCollapsed}
                  onClick={tree.collapseStep}
                >
                  <CollapseGlyph />
                </button>
                <button
                  className="fvr-icon fvr-expand"
                  data-tip={t('files.tree.expand')}
                  aria-label={t('files.tree.expand')}
                  disabled={!tree.canExpand}
                  onClick={tree.expandStep}
                >
                  <ExpandGlyph />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {ignoreError && <div className="fvr-none" role="alert">{ignoreError}</div>}
      {filter && !filter.any && <div className="fvr-none">{t('files.tree.filter.none')}</div>}
      <FileTree
        tree={tree}
        view={view}
        filter={filter}
        selectedPath={selectedDir ?? selectedPath}
        onSelect={pickFile}
        onPickDir={setSelectedDir}
        projectPath={root}
        acts={{ git, onCompare, onHistory, onIgnore: root ? ignorePath : undefined }}
      />
    </>
  )
}
