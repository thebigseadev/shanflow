// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createElement, useCallback, useEffect, useState } from 'react'
import type { DemoMount, FileContent } from '@shared/protocol'
import { Button } from '../components/controls/Button'
import { ChevronDown, Compass, GlobeGlyph } from '../components/icons'
import { RailMenu, type MenuPos } from '../components/sidebar/RailMenu'
import { useT } from '../i18n'

interface WebviewElement extends HTMLElement {
  getWebContentsId(): number
  insertCSS(css: string): Promise<string>
}

function findMarks(): string {
  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name)
  return `::search-text { background-color: ${token('--selection')}; color: currentcolor }
::search-text:current { background-color: ${token('--accent')}; color: ${token('--accent-contrast')} }`
}

export function HtmlPage({ content, onBrowse }: { content: FileContent; onBrowse?: ((path: string) => void) | undefined }): React.JSX.Element {
  const t = useT()
  const [demo, setDemo] = useState<(DemoMount & { of: FileContent; load: number }) | null>(null)
  const [guest, setGuest] = useState(-1)
  const [refused, setRefused] = useState<readonly number[]>([])
  const { path } = content

  useEffect(() => window.api.onDemoBlocked((id) => setRefused((was) => (was.includes(id) ? was : [...was, id]))), [])
  useEffect(() => {
    let live = true
    window.api.mountDemo(path).then((mount) => {
      if (live) setDemo((was) => ({ ...mount, of: content, load: (was?.load ?? 0) + 1 }))
    })
    return () => {
      live = false
    }
  }, [path, content])
  const ref = useCallback((el: WebviewElement | null) => {
    if (!el) return undefined
    const ready = (): void => {
      setGuest(el.getWebContentsId())
      void el.insertCSS(findMarks())
    }
    el.addEventListener('dom-ready', ready)
    return () => el.removeEventListener('dom-ready', ready)
  }, [])

  if (demo?.of.path !== path) return <div className="fv-html" />
  if (demo.tooBig)
    return (
      <div className="fv-html">
        <div className="fv-html-none">
          <div className="wt">{t('files.html.tooBig.title')}</div>
          <div className="ws">{t('files.html.tooBig.body')}</div>
          {demo.canOpen && <OpenInBrowser path={path} onBrowse={onBrowse} />}
        </div>
      </div>
    )
  return (
    <div className="fv-html">
      {createElement('webview', { key: demo.load, ref, className: 'fv-webview', partition: 'demo', src: demo.url })}
      {refused.includes(guest) && (
        <div className="fv-html-strip" role="status">
          <span>{t('files.html.offline')}</span>
          {demo.canOpen && <OpenInBrowser path={path} onBrowse={onBrowse} up />}
        </div>
      )}
    </div>
  )
}

function OpenInBrowser({ path, onBrowse, up }: { path: string; onBrowse: ((path: string) => void) | undefined; up?: boolean }): React.JSX.Element {
  const t = useT()
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [pos, setPos] = useState<MenuPos | null>(null)
  const open = (e: React.MouseEvent): void => {
    const at = button!.getBoundingClientRect()
    setPos({ ...(up ? { x: at.right, y: at.top - 5 } : { x: at.left, y: at.bottom }), fromKeyboard: e.detail === 0 })
  }
  const pick = (go: (path: string) => void) => () => {
    setPos(null)
    go(path)
  }
  return (
    <>
      <Button ref={setButton} aria-haspopup="menu" aria-expanded={pos !== null} onClick={(e) => (pos ? setPos(null) : open(e))}>
        {t('files.html.openInBrowser')}
        <ChevronDown />
      </Button>
      {pos && (
        <RailMenu pos={pos} endAt={!!up} onClose={() => setPos(null)} alsoInside={[{ current: button }]} className="ctx-menu in-file">
          {onBrowse && (
            <button onClick={pick(onBrowse)}>
              <GlobeGlyph /> {t('files.html.ourBrowser')}
            </button>
          )}
          <button onClick={pick((p) => void window.api.openInBrowser(p))}>
            <Compass /> {t('files.html.yourBrowser')}
          </button>
        </RailMenu>
      )}
    </>
  )
}
