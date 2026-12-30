// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AsideMessageRef } from '@shared/protocol'
import { useStore } from '../store'
import { messageRef } from '../store/aside-model'
import { docZoom } from '../fontScale'
import { copyText } from './lib/clipboard'
import { isCmdOrCtrl, isComposing, keyLetter } from './lib/keyboard'
import { keyText, keyTip } from './lib/chords'
import { Copy, QuoteMark, AskAside } from './icons'
import { trace } from './lib/trace'
import { selectedText } from './thread/prose/webCopy'
import { copySelection, selectionFormats, type CopyFormat } from './thread/prose/selection-copy'
import { codeAlone, inEnlargedReply } from './thread/prose/selection-model'
import { CopyAs } from './thread/prose/CopyAs'
import { endInAnswer, followSelectAll, noteCaret, selectWhole } from './thread/prose/select-turn'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../i18n'

const log = trace('app')

type SelSurface = 'thread' | 'file' | 'changes' | 'aside' | 'enlarged'
type Verb = 'copy' | 'quote' | 'ask'
type Sel = { text: string; range: Range; spoken: boolean; rich: boolean; rect: DOMRect; surface: SelSurface; done?: Verb; message?: AsideMessageRef }

const DONE: Record<Verb, MessageKey> = { copy: 'common.copied', quote: 'chrome.sel.quoted', ask: 'chrome.sel.opened' }

function selectionSurface(anchor: Element, focus: Element): SelSurface | null {
  if (anchor.closest('.aside-a') && focus.closest('.aside-a')) return 'aside'
  if (anchor.closest('.thread .col') && focus.closest('.thread .col')) return 'thread'
  if (anchor.closest('.glance-body') && focus.closest('.glance-body')) return 'file'
  if (anchor.closest('.review-diff') && focus.closest('.review-diff')) return 'changes'
  if (anchor.closest('.mag-content[data-reply]') && focus.closest('.mag-content')) return 'enlarged'
  return null
}

function inMessage(surface: SelSurface, range: Range): boolean {
  return surface === 'file' ? inEnlargedReply(range) : surface !== 'changes'
}

function turnMessage(turnEl: HTMLElement | null): AsideMessageRef | undefined {
  const ids = turnEl?.dataset.turnId ? [turnEl.dataset.turnId] : turnEl?.dataset.itemIds?.split(' ')
  if (!ids?.length) return undefined
  const s = useStore.getState()
  const own = new Set(ids)
  const words = ((s.activeId && s.threads[s.activeId]) || []).flatMap((it) =>
    own.has(it.id) && (it.role === 'user' || it.role === 'assistant') && it.text.trim() ? [it.text.trim()] : []
  )
  return words.length ? messageRef(ids[0], words.join('\n\n')) : undefined
}

export function threadSelection(): Sel | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null
  const text = selectedText(sel).trim()
  if (!text) return null
  const elOf = (n: Node | null): Element | null =>
    n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null
  const a = elOf(sel.anchorNode)
  const f = elOf(sel.focusNode)
  if (!a || !f) return null
  const surface = selectionSurface(a, f)
  if (!surface) return null
  if (surface !== 'aside' && a.closest('[contenteditable="true"], .asides-panel, .composer-wrap')) return null
  const turnEl = surface === 'thread' ? a.closest<HTMLElement>('.turn') : null
  const message = turnMessage(turnEl)
  const range = sel.getRangeAt(0).cloneRange()
  const spoken = inMessage(surface, range)
  return {
    text,
    range,
    spoken,
    rich: spoken && !codeAlone(range),
    rect: range.getBoundingClientRect(),
    surface,
    ...(message ? { message } : {})
  }
}

function barSelection(): Sel | null {
  const s = threadSelection()
  return s?.surface === 'enlarged' ? null : s
}

const copySel = (s: Sel, format: CopyFormat): Promise<boolean> =>
  s.rich ? copySelection(s.range, format, s.text) : copyText(s.text)

function onCopyEvent(e: ClipboardEvent): void {
  const s = threadSelection()
  if (!s?.spoken || !e.clipboardData) return
  e.clipboardData.setData('text/plain', (s.rich && selectionFormats(s.range)?.plain) || s.text)
  e.preventDefault()
}

export function placeSelMenu(
  rect: { top: number; bottom: number; left: number; width: number },
  menuW: number,
  menuH: number,
  viewportW: number
): { top: number; left: number } {
  let top = rect.top - menuH - 8
  if (top < 8) top = rect.bottom + 8
  const left = Math.max(8, Math.min(rect.left, viewportW - menuW - 8))
  return { top, left }
}

export function SelectionToolbar() {
  const t = useT()
  const quoteToComposer = useStore((s) => s.quoteToComposer)
  const seedAsideAttach = useStore((s) => s.seedAsideAttach)
  const quoteInAside = useStore((s) => s.quoteInAside)
  const [sel, setSel] = useState<Sel | null>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const shown = useRef(false)
  shown.current = !!sel
  const held = useRef(false)
  held.current = !!sel?.done

  useLayoutEffect(() => {
    if (!sel) {
      setPos(null)
      return
    }
    const m = menuRef.current
    if (!m) return
    const z = docZoom()
    const r = sel.rect
    setPos(
      placeSelMenu(
        { top: r.top / z, bottom: r.bottom / z, left: r.left / z, width: r.width / z },
        m.offsetWidth,
        m.offsetHeight,
        window.innerWidth / z
      )
    )
  }, [sel])

  useEffect(() => {
    const reposition = () => setSel((cur) => (cur && !held.current ? barSelection() : cur))
    const inMenu = (e: MouseEvent): boolean =>
      e.target instanceof Element && !!e.target.closest('.sel-menu, .sel-formats')
    let pressed = false
    const onMenu = (): void => {
      pressed = false
    }
    const onMouseUp = (e: MouseEvent) => {
      pressed = false
      endInAnswer()
      noteCaret(true)
      if (inMenu(e)) return
      setTimeout(() => setSel(barSelection()), 0)
    }
    const onMouseDown = (e: MouseEvent) => {
      pressed = true
      if (!inMenu(e)) setSel(null)
    }
    const onSelChange = () => {
      if (followSelectAll(pressed)) {
        setSel(barSelection())
        return
      }
      setSel((cur) => (cur && !held.current && !barSelection() ? null : cur))
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isComposing(e)) return
      if (e.key === 'Escape') {
        if (!shown.current) return
        e.preventDefault()
        e.stopPropagation()
        setSel(null)
        return
      }
      if (!isCmdOrCtrl(e) || e.shiftKey || e.altKey) return
      if (keyLetter(e) === 'c') {
        const s = threadSelection()
        if (s) {
          e.preventDefault()
          void copySel(s, 'plain')
          setSel(null)
        }
      }
      if (keyLetter(e) === 'a' && selectWhole(e.target)) {
        e.preventDefault()
        setSel(barSelection())
      }
    }
    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('contextmenu', onMenu)
    document.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    document.addEventListener('selectionchange', onSelChange)
    document.addEventListener('keydown', onKey)
    document.addEventListener('copy', onCopyEvent)
    return () => {
      document.removeEventListener('mouseup', onMouseUp)
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('contextmenu', onMenu)
      document.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
      document.removeEventListener('selectionchange', onSelChange)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('copy', onCopyEvent)
    }
  }, [])

  useEffect(() => {
    if (!sel?.done) return
    const t = setTimeout(() => setSel(null), 900)
    return () => clearTimeout(t)
  }, [sel?.done])

  if (!sel) return null

  const verb = (v: Verb, run: () => void) => () => {
    if (sel.done) return
    log('sel-action', { action: v, len: sel.text.length })
    run()
    setSel({ ...sel, done: v })
  }
  const label = (v: Verb, name: string) => (sel.done === v ? t(DONE[v]) : name)
  const cls = (v: Verb) => (sel.done === v ? 'done' : undefined)
  const inAside = sel.surface === 'aside'

  return (
    <div
      ref={menuRef}
      className={sel.surface === 'file' || sel.surface === 'changes' ? 'sel-menu in-file' : 'sel-menu'}
      role="toolbar"
      aria-label={t('chrome.sel.label')}
      onMouseDown={(e) => e.preventDefault()}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
    >
      <button
        type="button"
        className={cls('copy')}
        data-tip={t('common.copy')}
        data-key={keyText({ code: 'KeyC', accel: true })}
        onClick={verb('copy', () => void copySel(sel, 'plain'))}
      >
        <Copy />
        {label('copy', t('common.copy'))}
      </button>
      {sel.rich && sel.surface !== 'file' && !sel.done && <CopyAs pick={(format) => verb('copy', () => void copySel(sel, format))()} />}
      <button
        type="button"
        className={cls('quote')}
        onClick={verb('quote', () => (inAside ? quoteInAside(sel.text) : quoteToComposer(sel.text)))}
      >
        <QuoteMark />
        {label('quote', t('chrome.va.quote'))}
      </button>
      {!inAside && (
        <button
          type="button"
          className={cls('ask')}
          data-tip={t('chrome.va.aside')}
          {...keyTip('asides')}
          onClick={verb('ask', () => seedAsideAttach(sel.text, sel.message))}
        >
          <AskAside />
          {label('ask', t('chrome.va.aside'))}
        </button>
      )}
    </div>
  )
}
