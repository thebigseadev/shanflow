// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Look } from './look'

const CSS = `
.wf {
  --bg: #101418; --bar: #1b222b; --bar-panel: #12161c; --bar-card: #171d25; --line: #2a323c; --text: #dee5ee; --text-2: #9ba7b4;
  --fill: rgba(255,255,255,.07); --fill-on: rgba(255,255,255,.11); --danger: #f08a8a; --danger-on: rgba(240,138,138,.14); --accent-hover: #e8b655;
  position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; background: var(--bg); color: var(--text);
  font: calc(14px * var(--k))/1.45 "Instrument Sans Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased;
}
.wf[data-theme="light"] {
  --bg: #fcfcfa; --bar: #f5f4f0; --bar-panel: #fcfcfa; --bar-card: #f6f5f1; --line: #e0ded7; --text: #22272e; --text-2: #5b636d;
  --fill: rgba(0,0,0,.05); --fill-on: rgba(0,0,0,.085); --danger: #b3372f; --danger-on: rgba(179,55,47,.1); --accent-hover: #c8932f;
}
.bar { flex: none; box-sizing: border-box; height: 38px; background: var(--bar); border-bottom: 1px solid var(--line); -webkit-app-region: drag; }
.bar[data-ground="panel"] { background: var(--bar-panel); }
.bar[data-ground="card"] { background: var(--bar-card); }
.msg { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; align-items: center; justify-content: safe center; padding: 24px 24px 62px; text-align: center; }
h1 { margin: 0; font-size: calc(17px * var(--k)); font-weight: 600; line-height: 1.3; text-wrap: balance; }
p { margin: 6px 0 0; max-width: 40em; color: var(--text-2); text-wrap: balance; }
p:empty { margin: 0; }
.acts { display: flex; gap: 8px; margin-top: 20px; }
.alone + .acts { margin-top: 12px; }
button { height: calc(30px * var(--k)); padding: 0 calc(14px * var(--k)); border: 0; border-radius: 6px; background: var(--fill); color: var(--text); font: inherit; font-weight: 500; cursor: pointer; }
button:hover { background: var(--fill-on); }
.reload { background: #d9a441; color: #16110a; }
.reload:hover { background: var(--accent-hover); }
.stops { color: var(--danger); }
.stops:hover { background: var(--danger-on); }
button:focus-visible { outline: 2px solid #d9a441; outline-offset: 2px; }
`

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

export function button(className: string, text: string, press: () => void): HTMLButtonElement {
  const el = make('button', className, text)
  el.addEventListener('click', press)
  return el
}

export function draw(look: Look, ground: 'sidebar' | 'panel' | 'card', lines: HTMLElement[], buttons: HTMLButtonElement[]): void {
  const style = document.createElement('style')
  style.textContent = CSS
  const page = make('div', 'wf')
  page.dataset.theme = look.theme
  page.style.setProperty('--k', String(look.textScale))
  page.setAttribute('role', 'alertdialog')
  page.setAttribute('aria-label', lines[0]!.textContent)
  if (lines[1]) page.setAttribute('aria-describedby', lines[1].id)
  const bar = make('div', 'bar')
  bar.dataset.ground = ground
  const message = make('div', 'msg')
  const acts = make('div', 'acts')
  acts.append(...buttons)
  message.append(...lines, acts)
  page.append(bar, message)
  const host = document.createElement('div')
  host.style.cssText = 'all: initial; position: fixed; inset: 0;'
  host.attachShadow({ mode: 'open' }).append(style, page)
  document.documentElement.removeAttribute('style')
  document.body.replaceChildren(host)
  buttons[0]!.focus()
}
