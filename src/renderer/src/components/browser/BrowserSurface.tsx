// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect } from 'react'
import type { BrowserPage } from '@shared/protocol'
import { browserShownId, useStore } from '../../store'
import { toolInWindow } from '../../store/tool-scope'
import { engineName } from './state/bound'
import { PlacementFrame } from '../lib/placement/PlacementFrame'
import type { InWindowPlacement, PlacementMode } from '../lib/placement/mode'
import { useListSplit } from '../lib/placement/ListStop'
import { EqBars } from '../agents/bgGlyphs'
import { pageTitle } from './address'
import { useBrowserListToggle, brwClass, type BrowserListMode } from './useBrowserListToggle'
import { PageColumn } from './PageColumn'
import { PageList } from './PageList'
import { PageView } from './PageView'
import { useT } from '../../i18n'

const NO_PAGES: BrowserPage[] = []
const MODES: PlacementMode[] = ['popover', 'float', 'dock', 'full', 'window']

const fieldOwnsEscape = (): boolean => document.activeElement?.matches('.brw input') === true

export function BrowserSurface({ placement }: { placement: InWindowPlacement }): React.JSX.Element {
  const t = useT()
  const sessionId = useStore((s) => s.activeId)
  const pop = useStore((s) => s.browserPop)
  const listOnly = placement === 'dock' && pop
  const { pages, shown, page, mode, of, lt, lead, heldAway, probe, list } = useBrowserLayout(placement, sessionId, listOnly)
  const closeBrowser = useStore((s) => s.closeBrowser)
  const onPlacement = usePlaceBrowser()
  const holder = useStore((s) => (sessionId && pages.some((p) => p.control === 'agent') ? engineName(s, sessionId) : null))
  const toList = useToList(sessionId)
  const away = useStore((s) => toolInWindow(s, 'browser'))
  const dismiss = useStore((s) => s.dismissTool)
  useEffect(() => {
    if (away) dismiss('browser')
  }, [away, dismiss])
  if (away) return <></>
  return (
    <PlacementFrame
      className={brwClass(lt.cover, page)}
      placement={placement}
      allowedModes={MODES}
      onPlacement={onPlacement}
      label={t('files.browser.title')}
      title={<HeadTitle page={page} lead={lead} held={heldAway} cover={lt.cover} beside={mode === 'beside'} />}
      aside={mode === 'beside' && of ? <PageColumn {...of} toggle={lt.toggle} list={list} named /> : null}
      widthTool="browser"
      draggable
      resizable
      closeInDock
      onClose={placement === 'popover' ? toList : closeBrowser}
      ownsEscape={fieldOwnsEscape}
      closeTitle={placement === 'popover' ? t('files.browser.backToPages') : t('files.browser.close')}
      {...(holder ? { waiting: { window: t('files.browser.held.window', { engine: holder }) } } : {})}
    >
      {sessionId ? (
        <BrowserBody
          sessionId={sessionId}
          pages={pages}
          page={page}
          list={placement !== 'popover' && mode === 'narrow' && !page}
          selected={listOnly ? (shown?.id ?? null) : null}
        />
      ) : (
        <div className="pfacet-body">
          <div className="ov-empty">{t('files.noSession')}</div>
        </div>
      )}
      {lt.slide}
      {probe}
    </PlacementFrame>
  )
}

function useBrowserLayout(placement: InWindowPlacement, sessionId: string | null, listOnly: boolean) {
  const { stop, probe } = useListSplit('browser', placement, true, { host: '.brw' })
  const wide = stop.wide && placement !== 'popover' && !listOnly
  const { pages, page: shown } = useShownPage(sessionId, wide)
  const page = listOnly ? null : shown
  const mode: BrowserListMode = !wide ? 'narrow' : stop.beside ? 'beside' : 'hidden'
  const of = sessionId ? { sessionId, pages, selected: page?.id ?? null } : null
  const lt = useBrowserListToggle(stop, mode, placement === 'popover' ? undefined : page?.id, of)
  const led = leads(placement, mode, !!sessionId && !!page)
  const lead = led || mode === 'hidden' ? lt.toggle : null
  const heldAway = led && mode === 'narrow' && pages.some((p) => p.control === 'agent' && p.id !== page?.id)
  return { pages, shown, page, mode, of, lt, lead, heldAway, probe, list: stop.list }
}

const leads = (placement: InWindowPlacement, mode: BrowserListMode, open: boolean): boolean => open && mode !== 'beside' && placement !== 'popover'

function useToList(sessionId: string | null): () => void {
  const showPage = useStore((s) => s.showBrowserPage)
  return () => {
    if (sessionId) showPage(sessionId, null)
  }
}

function usePlaceBrowser(): (m: PlacementMode) => void {
  const place = useStore((s) => s.placeBrowser)
  const toWindow = useStore((s) => s.placeToolWindow)
  return useCallback((m: PlacementMode) => (m === 'window' ? void toWindow('browser') : place(m as Exclude<PlacementMode, 'window' | 'bottom'>)), [place, toWindow])
}

function HeadTitle(p: { page: BrowserPage | null; lead: React.ReactNode; held: boolean; cover: boolean; beside: boolean }): React.JSX.Element {
  const t = useT()
  const name = p.cover || !p.page ? (p.beside ? t('files.browser.newPage') : t('files.browser.title')) : pageTitle(p.page)
  return (
    <>
      {p.lead}
      {p.held && <EqBars />}
      <span className={p.lead && !p.cover && p.page ? 'bw-title reg' : 'bw-title'}>{name}</span>
    </>
  )
}

function useShownPage(sessionId: string | null, full: boolean): { pages: BrowserPage[]; page: BrowserPage | null } {
  const pages = useStore((s) => (sessionId ? s.browserPages[sessionId] : undefined)) ?? NO_PAGES
  const id = useStore((s) => (sessionId ? browserShownId(s, sessionId, full) : null))
  return { pages, page: pages.find((p) => p.id === id) ?? null }
}

function BrowserBody({
  sessionId,
  pages,
  page,
  list,
  selected
}: {
  sessionId: string
  pages: BrowserPage[]
  page: BrowserPage | null
  list: boolean
  selected: string | null
}): React.JSX.Element {
  return (
    <div className="bw-body">
      {list ? <PageList sessionId={sessionId} pages={pages} selected={selected} /> : <PageView page={page} sessionId={sessionId} />}
    </div>
  )
}
