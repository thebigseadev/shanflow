// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { IBufferRange, ILink, ILinkHandler, ILinkProvider, Terminal } from '@xterm/xterm'

const URL_RE = /https?:\/\/[^\s"'<>`]+/g
const TRAILING = /[.,;:!?)\]}]+$/

const TIP_CHARS = 400

export function openLink(_e: MouseEvent, uri: string): void {
  if (/^https?:\/\//i.test(uri)) window.open(uri, '_blank')
}

function tipText(uri: string): string {
  const url = new URL(uri)
  if (url.href.length <= TIP_CHARS) return url.href
  url.username = url.password = ''
  return `${url.href.slice(0, TIP_CHARS - 1)}…`
}

export function forgetReplacedLinks(term: Terminal): void {
  const core = (term as unknown as { _core: { linkifier?: { currentLink?: unknown; _activeLine: number } } })._core
  term.onWriteParsed(() => {
    if (core.linkifier && !core.linkifier.currentLink) core.linkifier._activeLine = -1
  })
}

function tipAnchor(term: Terminal, tip: string, { start, end }: IBufferRange): HTMLElement {
  const screen = term.element!.querySelector('.xterm-screen')!
  const [w, h] = [screen.clientWidth / term.cols, screen.clientHeight / term.rows]
  const el = document.createElement('span')
  el.className = 'term-link-tip'
  el.dataset.tip = tip
  el.style.left = `${(start.x - 1) * w}px`
  el.style.top = `${(start.y - 1 - term.buffer.active.viewportY) * h}px`
  el.style.width = `${(end.x - start.x + 1) * w}px`
  el.style.height = `${h}px`
  screen.append(el)
  return el
}

export function oscLinkHandler(term: Terminal): ILinkHandler {
  let anchor: HTMLElement | undefined
  const leave = (): void => {
    delete anchor?.dataset.tip
    anchor?.remove()
  }
  return {
    activate: openLink,
    hover: (_e, uri, range) => {
      leave()
      const shown = term.buffer.active.getLine(range.start.y - 1)?.translateToString(true, range.start.x - 1, range.end.x)
      if (shown === uri) return
      anchor = tipAnchor(term, tipText(uri), range)
      anchor.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
    },
    leave
  }
}

export function findUrls(text: string): { url: string; start: number }[] {
  return [...text.matchAll(URL_RE)].map((m) => ({ url: m[0].replace(TRAILING, ''), start: m.index }))
}

export function urlLinkProvider(term: Terminal): ILinkProvider {
  return {
    provideLinks: (y, callback) => {
      const buffer = term.buffer.active
      let top = y - 1
      while (top > 0 && buffer.getLine(top)?.isWrapped) top--
      let bottom = y - 1
      while (buffer.getLine(bottom + 1)?.isWrapped) bottom++
      let text = ''
      for (let row = top; row <= bottom; row++) text += buffer.getLine(row)?.translateToString(row === bottom) ?? ''
      const cols = term.cols
      const at = (i: number): { x: number; y: number } => ({ x: (i % cols) + 1, y: top + Math.floor(i / cols) + 1 })
      const links: ILink[] = findUrls(text).map(({ url, start }) => {
        const range: IBufferRange = { start: at(start), end: at(start + url.length - 1) }
        return { range, text: url, activate: openLink }
      })
      callback(links.filter((l) => l.range.start.y <= y && l.range.end.y >= y))
    }
  }
}
