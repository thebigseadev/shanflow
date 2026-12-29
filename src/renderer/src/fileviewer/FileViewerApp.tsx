// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FileOpenRequest, PlacedFile, ViewerProject } from '@shared/protocol'
import { trace } from '../components/lib/trace'
import { ViewActionBar, useViewActions } from '../components/lib/ViewActions'
import { copyText } from '../components/lib/clipboard'
import { inlineContent, paneOwnsZoom, renderedKind, type RenderedKind } from './FileBody'
import { FindBar } from './FindBar'
import { useViewerFind } from './ViewerFind'
import { useContentZoom } from './useContentZoom'
import { useImageZoom } from './useImageZoom'
import { useKeyRouter } from '../shortcuts/useKeyRouter'
import { VIEWER_BINDINGS, viewerEscape } from '../shortcuts/window-bindings'
import { MaximizeButton } from '../components/lib/placement/MaximizeButton'
import { PlacementSwitcher } from '../components/lib/placement/PlacementSwitcher'
import type { PlacementMode } from '../components/lib/placement/mode'
import { FILES_RUNGS } from './filesRungs'
import { ReaderPage, type PageReader } from './ReaderParts'
import { WindowSplit } from './WindowSplit'
import { ViewerGitFiles } from './ViewerGitFiles'
import { ViewerTabs, type Tab } from './ViewerTabs'
import { useListSplit } from '../components/lib/placement/ListStop'
import { FacesPair } from './FacesPair'
import { BranchCompare } from './BranchCompare'
import { useReaderPrefs } from '../components/review/TimePointReader'
import { useT } from '../i18n'

const log = trace('fileviewer')

const compareId = (path: string, branch: string): string => `${path}\0vs\0${branch}`

export function FileViewerApp(): React.JSX.Element {
  const t = useT()
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [project, setProject] = useState<ViewerProject | null>(null)
  const { stop, probe } = useListSplit('files', 'window', true)
  const bodyRef = useRef<HTMLDivElement>(null)

  const active = tabs.find((t) => t.id === activeId) ?? null
  const comparing = active?.compare != null
  const prefs = useReaderPrefs()
  const content = comparing ? undefined : active?.content
  const rk = active ? renderedKind(content, active.path) : null
  const isMd = rk === 'markdown'
  const isHtml = rk === 'html'
  const zoom = useContentZoom(
    bodyRef,
    activeId ?? undefined,
    !paneOwnsZoom(content, rk, active?.raw ?? false, active?.preview ?? false)
  )
  const image = useImageZoom(bodyRef, activeId ?? '')
  const picture = content?.kind === 'image'
  const find = useViewerFind({ content, rk, raw: !!active?.raw, preview: !!active?.preview }, bodyRef)

  async function openTab(req: FileOpenRequest & { path: string }): Promise<void> {
    {
      const id = req.inline?.id ?? req.path
      const seeded = req.inline ? inlineContent(req.path, req.inline) : undefined
      log('open', { path: req.path, line: req.line, ...(req.inline ? { inline: id } : {}) })
      setTabs((prev) =>
        prev.some((t) => t.id === id)
          ? prev.map((t) => (t.id === id ? { ...t, line: req.line } : t))
          : [
              ...prev,
              {
                id,
                path: req.path,
                line: req.line,
                raw: false,
                preview: !req.inline && req.line === undefined,
                inline: !!req.inline,
                content: seeded
              }
            ]
      )
      setActiveId(id)
      if (req.inline) return
      const content = await window.api.readFile(req.path, req.line)
      if (content.kind === 'missing')
        log.error('load', { path: req.path, kind: content.kind })
      else log('load', { path: req.path, kind: content.kind, lang: content.lang })
      setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, content, line: req.line, stale: false } : t)))
    }
  }

  useEffect(() => {
    const off = window.api.onFileOpen((req: FileOpenRequest) => {
      if (req.project) setProject(req.project)
      if (req.path) void openTab({ ...req, path: req.path })
    })
    window.api.fileViewerReady()
    return off
  }, [])

  const watched = useRef<Set<string>>(new Set())
  useEffect(() => {
    reconcileWatchers(
      new Set(tabs.filter((t) => !t.inline).map((t) => t.path)),
      watched.current,
      (p) =>
        void window.api.watchViewerFile(p).catch(() => {
          watched.current.delete(p)
        }),
      (p) =>
        void window.api.unwatchViewerFile(p).catch(() => {
          watched.current.add(p)
        })
    )
  }, [tabs])

  useEffect(
    () =>
      window.api.onFileChanged(async ({ path }) => {
        if (!watched.current.has(path)) return
        log('changed', { path })
        setTabs((prev) => prev.map((t) => (t.path === path && !t.inline && !t.compare ? { ...t, stale: true } : t)))
        const content = await window.api.readFile(path)
        setTabs((prev) => prev.map((t) => (t.path === path && t.compare ? { ...t, content } : t)))
      }),
    []
  )

  async function reload(tab: Tab): Promise<void> {
    const content = await window.api.readFile(tab.path)
    log('reload', { path: tab.path, kind: content.kind })
    setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, content, stale: false } : t)))
  }

  function openCompare(path: string, branch: string): void {
    const id = compareId(path, branch)
    log('compare', { path })
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev
      const tab: Tab = { id, path, raw: false, preview: false, compare: branch }
      const own = prev.findIndex((t) => t.path === path && !t.compare)
      return own < 0 ? [...prev, tab] : [...prev.slice(0, own + 1), tab, ...prev.slice(own + 1)]
    })
    setActiveId(id)
  }

  function selectTab(id: string): void {
    setActiveId(id)
  }

  function closeTab(id: string | null): void {
    const idx = tabs.findIndex((t) => t.id === id)
    const next = tabs.filter((t) => t.id !== id)
    if (next.length === 0 && (!project || tabs.length === 0)) {
      window.close()
      return
    }
    setTabs(next)
    if (id === activeId) setActiveId(next[Math.min(idx, next.length - 1)]?.id ?? null)
  }

  useKeyRouter(
    VIEWER_BINDINGS,
    {
      findOpen: find.isOpen,
      tabIds: tabs.map((t) => t.id),
      activeTab: activeId,
      selectTab,
      openFind: find.open,
      closeFind: find.close,
      resetZoom: picture ? image.toFit : zoom.reset,
      stepZoom: picture ? image.step : zoom.step,
      closeTab: () => closeTab(activeId),
      maximized: stop.solo,
      restore: () => stop.setSolo(false)
    },
    viewerEscape
  )

  function setRaw(id: string, raw: boolean): void {
    log('view-mode', { path: id, mode: raw ? 'raw' : 'rendered' })
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, raw } : t)))
  }

  function setPreview(id: string, preview: boolean): void {
    log('view-mode', { path: id, mode: preview ? 'html-preview' : 'html-code' })
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, preview } : t)))
  }

  const va = useViewActions({
    surface: 'fileviewer',
    selectionRoot: bodyRef,
    base: () => content?.text || '',
    envelope: () => (active?.line != null ? `${active.path}:${active.line}` : (active?.path ?? ''))
  })

  const place = (placement: PlacementMode): void => {
    if (!project || (placement !== 'float' && placement !== 'dock' && placement !== 'full')) return
    log('place', { placement })
    void window.api
      .toMainWindow({
        kind: 'place-files',
        sessionId: project.sessionId ?? '',
        root: project.path,
        placement,
        file: active && !active.inline ? placedFile(active, rk) : null
      })
      .then(() => window.close())
  }

  const wrap = active?.wrap ?? isMd
  const reader: PageReader = {
    path: active?.path ?? '',
    content,
    raw: active?.raw ?? false,
    preview: active?.preview ?? false,
    rk,
    find: find.text,
    canFind: find.canFind,
    lineFind: find.lineFind,
    bodyRef,
    wrap,
    toggleWrap: () => setTabs((prev) => prev.map((t) => (t.id === activeId ? { ...t, wrap: !wrap } : t))),
    canWrap: find.lineFind,
    stale: !!active?.stale,
    reload: () => void reload(active!)
  }

  return (
    <ViewerGitFiles project={project}>
      <section
        className={['fv-window', isMd && 'is-md', isHtml && 'is-html'].filter(Boolean).join(' ')}
        role="dialog"
        aria-label={t('files.viewer.label')}
      >
        <WindowSplit
          project={project}
          stop={stop}
          probe={probe}
          openPath={active?.path ?? null}
          onOpen={(path) => void openTab({ path })}
          onCompare={openCompare}
          onHistory={(path, commit) => void window.api.toMainWindow({ kind: 'file-commit', path, commit })}
          bar={
            <>
              <ViewerTabs tabs={tabs} activeId={activeId} shown={`${rk}|${content?.kind}|${stop.solo}`} onSelect={selectTab} onClose={closeTab} />
              <div className="fv-acts no-drag">
                {active && rk && (
                  <FacesPair
                    rule={false}
                    rendered={isHtml ? active.preview : !active.raw}
                    onShow={(r) => (isHtml ? setPreview(active.id, r) : setRaw(active.id, !r))}
                  />
                )}
                {content?.kind === 'text' && (
                  <ViewActionBar
                    va={va}
                    verbs={[{ verb: 'copy', title: t('common.copy'), run: copyText }]}
                    srcTitle={t('files.viewer.includeSource')}
                    iconOnly
                  />
                )}
                {active && project && (stop.beside || stop.solo) && (
                  <>
                    {!comparing && <span className="qv-rule" aria-hidden="true" />}
                    <MaximizeButton maximized={stop.solo} onToggle={() => stop.setSolo(!stop.solo)} />
                  </>
                )}
                {project && <PlacementSwitcher placement="window" allowedModes={FILES_RUNGS} onPlacement={place} label={t('files.placement')} />}
              </div>
            </>
          }
        >
          {active?.compare != null && (
            <div className="fv-bodywrap fv-cmp">
              <BranchCompare
                path={active.path}
                branch={active.compare}
                stamp={active.content}
                prefs={prefs}
                onOpenAt={(line) => void openTab({ path: active.path, line })}
              />
            </div>
          )}
          <div className="fv-bodywrap" hidden={!active || comparing}>
            <ReaderPage
              reader={reader}
              image={image}
              imageTools
              zoom={zoom}
              pageFind={find.pageOpen && <FindBar onClose={find.close} />}
              onBrowse={(path) => void window.api.toMainWindow({ kind: 'browse-file', path })}
            />
          </div>
        </WindowSplit>
      </section>
    </ViewerGitFiles>
  )
}

function placedFile(tab: Tab, rk: RenderedKind | null): PlacedFile {
  if (tab.compare != null) return { path: tab.path, compare: tab.compare }
  return { path: tab.path, line: tab.line, ...(rk ? { rendered: rk === 'html' ? tab.preview : !tab.raw } : {}) }
}

export function reconcileWatchers(
  open: Set<string>,
  watched: Set<string>,
  watch: (path: string) => void,
  unwatch: (path: string) => void
): void {
  for (const p of open) {
    if (!watched.has(p)) {
      watched.add(p)
      watch(p)
    }
  }
  for (const p of [...watched]) {
    if (!open.has(p)) {
      watched.delete(p)
      unwatch(p)
    }
  }
}
