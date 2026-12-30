// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { AsidePage, AsideState } from '../../store/types'
import { CLOSED_ASIDES, findAside } from '../../store/aside-model'
import { asideEsc } from '../../store/aside-esc'
import { sheetOverPopover } from '../../store/surface-ladder'
import { trace } from '../lib/trace'
import { PlacementShell } from '../lib/placement/PlacementShell'
import type { PlacementMode } from '../lib/placement/mode'
import { AsideNav, useAsideSlide } from './useAsideSlide'
import { SplitLayout, useListSplit, type ListStop } from '../lib/placement/ListStop'
import { ASIDE_MODES, type AsidePlacement } from '../../store/slices/aside-placement'
import { useAsideHead } from './AsideHead'
import { AsideList } from './AsideList'
import { AsideConversation } from './AsideConversation'
import { AsideFoot } from './AsideFoot'
import { useT } from '../../i18n'

const log = trace('app')

function shownPage(st: AsideState): AsidePage {
  const gone = st.page.at === 'aside' && !findAside(st, st.page.id)
  if (st.page.at !== 'list' && !gone) return st.page
  return st.loaded && !st.list.length ? { at: 'new' } : { at: 'list' }
}

function AsideEmpty() {
  const t = useT()
  return (
    <div className="aside-empty">
      <h2>{t('thread.aside.emptyTitle')}</h2>
      <p>{t('thread.aside.emptyBody')}</p>
    </div>
  )
}

function useAsidesLifecycle(sessionId: string): void {
  const loadAsides = useStore((s) => s.loadAsides)
  const prepareAside = useStore((s) => s.prepareAside)
  const releaseAside = useStore((s) => s.releaseAside)
  useEffect(() => {
    log('asides-open', { sessionId })
    loadAsides(sessionId)
    prepareAside(sessionId)
    return () => {
      log('asides-close', { sessionId })
      releaseAside(sessionId)
    }
  }, [sessionId])
}

const escHeld = (at: AsidePlacement): boolean => at !== 'popover' || sheetOverPopover(useStore.getState())
const popoverEsc = (inside: boolean): void => {
  const s = useStore.getState()
  if (inside) asideEsc(s)!.run()
  else s.toggleAsides()
}

function AsidesBody({ sessionId, st, page, stop, slide }: { sessionId: string; st: AsideState; page: AsidePage; stop: ListStop; slide: ReactNode }) {
  const aside = page.at === 'aside' ? findAside(st, page.id) : undefined
  if (page.at === 'list') return st.loaded ? <AsideList sessionId={sessionId} list={st.list} from={undefined} /> : <div className="aside-list" />
  if (page.at === 'new' && st.loaded && !st.list.length)
    return (
      <>
        <AsideEmpty />
        <AsideFoot sessionId={sessionId} aside={aside} quote={page.quote} />
      </>
    )
  return (
    <>
      <SplitLayout
        tool="asides"
        stop={stop}
        list={<AsideNav sessionId={sessionId} list={st.list} from={aside?.id} />}
        item={
          <>
            <AsideConversation sessionId={sessionId} aside={aside} />
            <AsideFoot sessionId={sessionId} aside={aside} quote={page.quote} />
          </>
        }
      />
      {!stop.beside && slide}
    </>
  )
}

export function AsidesPanel({ sessionId, placement }: { sessionId: string; placement: AsidePlacement }) {
  const t = useT()
  const st = useStore((s) => s.asides[sessionId]) ?? CLOSED_ASIDES
  const setAsidePlacement = useStore((s) => s.setAsidePlacement)
  const toggleAsides = useStore((s) => s.toggleAsides)
  useAsidesLifecycle(sessionId)

  const page = shownPage(st)
  const aside = page.at === 'aside' ? findAside(st, page.id) : undefined
  const empty = page.at === 'new' && st.loaded && !st.list.length
  const inAside = page.at !== 'list' && !empty
  const head = useAsideHead(inAside, aside)
  const { stop, probe } = useListSplit('asides', placement, inAside)
  const lt = useAsideSlide(sessionId, st.list, inAside && page, stop)
  const shown = lt.cover ? { title: t('thread.aside.sideChats'), meta: undefined, actions: undefined } : head
  const onPlacement = (p: PlacementMode): void => {
    if (!(ASIDE_MODES as PlacementMode[]).includes(p)) return
    log('aside-placement', { placement: p })
    setAsidePlacement(p as AsidePlacement)
  }

  return (
    <PlacementShell
      className="asides-panel"
      placement={placement}
      allowedModes={ASIDE_MODES}
      onPlacement={onPlacement}
      widthTool="asides"
      floatOpening="380px"
      draggable
      resizable
      label={t('thread.aside.sideChats')}
      title={<span className="ts-name">{shown.title}</span>}
      meta={shown.meta}
      actions={shown.actions}
      lead={lt.toggle}
      closeInDock
      onClose={toggleAsides}
      closeTitle={t('common.close')}
      overlayAbove={() => escHeld(placement)}
      onPopoverEscape={popoverEsc}
    >
      <AsidesBody sessionId={sessionId} st={st} page={page} stop={stop} slide={lt.slide} />
      {probe}
    </PlacementShell>
  )
}
