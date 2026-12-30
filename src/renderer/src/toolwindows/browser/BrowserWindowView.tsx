// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { BrowserPage } from '@shared/protocol'
import { pageTitle } from '../../components/browser/address'
import { BrowserHost } from '../../components/browser/BrowserHost'
import { brwClass, useBrowserListToggle } from '../../components/browser/useBrowserListToggle'
import { PageColumn } from '../../components/browser/PageColumn'
import { PageView } from '../../components/browser/PageView'
import { newPageIn } from '../../components/browser/newPage'
import { useLocalListSplit } from '../../components/lib/placement/ListLayout'
import { engineName } from '../../components/browser/state/bound'
import { browserShownId } from '../../components/browser/state/shown'
import { pressed } from '../toolKeys'
import { type AppPush, useToolPush } from '../toolPush'
import { WindowOf } from '../../components/lib/placement/WindowOf'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { applyPush, handOff, handOffNow, hydrate, useWindowBrowser as useStore } from './windowBrowser'
import { useT } from '../../i18n'

const NO_PAGES: BrowserPage[] = []
const ACCEL = window.api.platform === 'darwin' ? 'metaKey' : 'ctrlKey'

export function BrowserWindowView({ sessionId }: { sessionId: string }): React.JSX.Element {
  const t = useT()
  const pages = useStore((s) => s.browserPages[sessionId]) ?? NO_PAGES
  const id = useStore((s) => browserShownId(s, sessionId, true))
  const engine = useStore((s) => engineName(s, sessionId))
  const page = pages.find((p) => p.id === id) ?? null
  const of = { sessionId, pages, selected: page?.id ?? null }
  const { stop, probe } = useLocalListSplit('browser', true, { host: '.tw-frame' })
  const mode = !stop.wide ? 'narrow' : stop.beside ? 'beside' : 'hidden'
  const lt = useBrowserListToggle(stop, mode, page?.id, of)
  useWindowSession(sessionId)
  useEffect(() => {
    document.title = page ? t('files.browser.windowTitle', { title: pageTitle(page) }) : t('files.browser.title')
  }, [page, t])
  const reason = pages.some((p) => p.control === 'agent') ? t('files.browser.held.page', { engine }) : undefined
  return (
    <>
      <ToolWindowFrame
        tool="browser"
        scope={{ kind: 'session', sessionId }}
        title={
          <>
            {t('files.browser.title')}
            <WindowOf />
          </>
        }
        offered={['dock', 'full']}
        waiting={reason ? { dock: reason, full: reason } : undefined}
        beforeBack={() => handOff(sessionId)}
        lead={leadToggle(mode, !!page) && lt.toggle}
        aside={mode === 'beside' ? <PageColumn {...of} toggle={lt.toggle} list={stop.list} /> : null}
      >
        <div className={brwClass(lt.cover, page)}>
          <div className="bw-body">
            <PageView page={page} sessionId={sessionId} />
          </div>
          {lt.slide}
          {probe}
        </div>
      </ToolWindowFrame>
      <BrowserHost />
    </>
  )
}

function useWindowSession(sessionId: string): void {
  useEffect(() => {
    void hydrate(sessionId)
    const away = (): void => handOffNow(sessionId)
    window.addEventListener('pagehide', away)
    return () => {
      window.removeEventListener('pagehide', away)
      void handOff(sessionId)
    }
  }, [sessionId])
  useToolPush((push: AppPush) => {
    if (push.tool === 'browser' && push.kind !== 'bound') applyPush(sessionId, push, (code) => runKey(sessionId, code))
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const step = pressed('browserBack', e) ? 'BracketLeft' : pressed('browserForward', e) ? 'BracketRight' : null
      if (step) {
        e.preventDefault()
        return runKey(sessionId, step)
      }
      if (!e[ACCEL] || e.altKey || !CHROME_KEYS.has(e.code)) return
      e.preventDefault()
      runKey(sessionId, e.code)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sessionId])
}

const CHROME_KEYS = new Set(['KeyF', 'KeyL', 'KeyT'])

function runKey(sessionId: string, code: string): void {
  const s = useStore.getState()
  const shown = browserShownId(s, sessionId, true)
  if (code === 'KeyL') return s.selectAddress(sessionId)
  if (code === 'KeyT') return newPageIn(s, sessionId)
  if (code === 'KeyW') return window.close()
  if (!shown) return
  if (code === 'KeyF') return s.openBrowserFind(shown)
  if (code === 'KeyR') return s.navigateBrowser(shown, 'reload')
  if (code === 'BracketLeft') return s.navigateBrowser(shown, 'back')
  if (code === 'BracketRight') s.navigateBrowser(shown, 'forward')
}

const leadToggle = (mode: string, page: boolean): boolean => mode === 'hidden' || (mode === 'narrow' && page)
