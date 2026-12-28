// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { trace } from '../../lib/trace'
import { codeFontPx, docZoom } from '../../../fontScale'
import { platform } from '../../lib/chords'
import { macTerminalKey, windowsTerminalKey } from './terminalKeys'
import { appTakes } from './shellKeys'
import { createTermSearch, type TermSearch } from './termSearch'
import { forgetReplacedLinks, oscLinkHandler, urlLinkProvider } from './termLinks'
import { cssVar, termMinContrast, termTheme } from './termTheme'

const log = trace('terminal')

export interface TerminalHandle {
  search: TermSearch
  mount(el: HTMLElement): void
  write(data: string, drawn?: () => void): void
  onData(cb: (data: string) => void): () => void
  onSelectionChange(cb: () => void): () => void
  getSelection(): string
  fit(grid?: { cols: number; rows: number }): { cols: number; rows: number }
  focus(): void
  dispose(): void
}

export type TerminalFactory = () => TerminalHandle

function loadWebgl(term: Terminal): void {
  try {
    const webgl = new WebglAddon()
    webgl.onContextLoss(() => webgl.dispose())
    term.loadAddon(webgl)
  } catch (e) {
    log('xterm.webgl-unavailable', { error: e instanceof Error ? e.message : String(e) })
  }
}

const fontPx = (): number => Math.round(codeFontPx() * docZoom())

export const createPlainXterm: TerminalFactory = () => createXterm({ webgl: false, transparent: true })

export function createXterm({ webgl = true, transparent = false }: { webgl?: boolean; transparent?: boolean } = {}): TerminalHandle {
  const term = new Terminal({
    allowTransparency: transparent,
    fontFamily: cssVar('--mono', 'ui-monospace, Menlo, monospace'),
    fontSize: fontPx(),
    lineHeight: 1.2,
    cursorBlink: true,
    allowProposedApi: true,
    theme: termTheme(transparent),
    minimumContrastRatio: transparent ? 1 : termMinContrast()
  })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.options.linkHandler = oscLinkHandler(term)
  term.registerLinkProvider(urlLinkProvider(term))
  forgetReplacedLinks(term)
  const search = createTermSearch(term)
  const ownKey = platform() === 'mac' ? macTerminalKey : windowsTerminalKey
  term.attachCustomKeyEventHandler((e) => !appTakes(e) && ownKey(e, term))
  let disposed = false
  let following = true
  const atEnd = (): boolean => term.buffer.active.viewportY >= term.buffer.active.baseY
  let settling = false
  term.onScroll(() => {
    if (!settling && term.element?.isConnected) following = atEnd()
  })
  const stickToEnd = (): void => {
    if (settling) return
    settling = true
    const once = term.onRender(() => {
      once.dispose()
      requestAnimationFrame(() => {
        if (!disposed) {
          term.scrollLines(-1)
          term.scrollToBottom()
        }
        settling = false
      })
    })
  }
  const retheme = new MutationObserver(() => {
    term.options.theme = termTheme(false)
    term.options.minimumContrastRatio = termMinContrast()
  })
  if (!transparent) retheme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return {
    search,
    mount(el) {
      term.open(el)
      if (webgl) loadWebgl(term)
      fit.fit()
      log('xterm.mount', { cols: term.cols, rows: term.rows })
    },
    write: (data, drawn) => term.write(data, drawn),
    onData: (cb) => {
      const d = term.onData(cb)
      return () => d.dispose()
    },
    onSelectionChange: (cb) => {
      const d = term.onSelectionChange(cb)
      return () => d.dispose()
    },
    getSelection: () => term.getSelection(),
    fit: (grid) => {
      if (term.options.fontSize !== fontPx()) term.options.fontSize = fontPx()
      const follow = following
      if (grid) term.resize(grid.cols, grid.rows)
      else fit.fit()
      if (follow) stickToEnd()
      log('xterm.fit', { cols: term.cols, rows: term.rows })
      return { cols: term.cols, rows: term.rows }
    },
    focus: () => term.focus(),
    dispose: () => {
      if (disposed) return
      disposed = true
      retheme.disconnect()
      log('xterm.dispose')
      term.dispose()
    }
  }
}
