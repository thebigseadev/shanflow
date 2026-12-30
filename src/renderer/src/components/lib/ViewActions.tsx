// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type RefObject } from 'react'
import { Copy, Quote, AskAside } from '../icons'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../i18n'

export type VaVerb = 'copy' | 'quote' | 'aside'

const VERB_FACE: Record<VaVerb, { Icon: typeof Copy; label: MessageKey }> = {
  copy: { Icon: Copy, label: 'common.copy' },
  quote: { Icon: Quote, label: 'chrome.va.quote' },
  aside: { Icon: AskAside, label: 'chrome.va.aside' }
}

function loadVaSrc(surface: string): boolean {
  try {
    return localStorage.getItem(`va.src.${surface}`) === '1'
  } catch {
    return false
  }
}
function saveVaSrc(surface: string, v: boolean): void {
  try {
    localStorage.setItem(`va.src.${surface}`, v ? '1' : '0')
  } catch {
  }
}

export interface ViewActions {
  surface: string
  src: boolean
  flash: VaVerb | null
  selection: () => Selection | null
  withSource: (text: string) => string
  payload: () => string
  flashVerb: (v: VaVerb) => void
  toggleSrc: () => void
}

export interface ViewActionSource {
  surface: string
  selectionRoot: RefObject<HTMLElement | null>
  base: () => string
  envelope: () => string
  readSelection?: (sel: Selection) => string
}

export function useViewActions({ surface, selectionRoot, base, envelope, readSelection = String }: ViewActionSource): ViewActions {
  const [src, setSrc] = useState(() => loadVaSrc(surface))
  const [flash, setFlash] = useState<VaVerb | null>(null)

  const selection = (): Selection | null => {
    const sel = window.getSelection()
    const within = sel && !sel.isCollapsed && selectionRoot.current && sel.anchorNode && selectionRoot.current.contains(sel.anchorNode)
    return within && readSelection(sel).trim() ? sel : null
  }
  const withSource = (text: string): string => {
    if (!src) return text
    return text ? `${envelope()}\n${text}` : envelope()
  }
  const payload = (): string => {
    const sel = selection()
    return withSource(sel ? readSelection(sel) : base())
  }
  const flashVerb = (v: VaVerb): void => {
    setFlash(v)
    setTimeout(() => setFlash((c) => (c === v ? null : c)), 900)
  }
  const toggleSrc = (): void => {
    const v = !src
    setSrc(v)
    saveVaSrc(surface, v)
  }
  return { surface, src, flash, selection, withSource, payload, flashVerb, toggleSrc }
}

export interface ViewVerb {
  verb: VaVerb
  title: string
  run: (payload: string) => void
}

export function ViewActionBar({
  va,
  verbs,
  srcTitle,
  iconOnly = false
}: {
  va: ViewActions
  verbs: ViewVerb[]
  srcTitle: string
  iconOnly?: boolean
}) {
  const t = useT()
  return (
    <div
      className="va"
      data-va
      data-va-verbs={verbs.map((v) => v.verb).join(' ')}
      data-va-surface={va.surface}
      onMouseDown={(e) => e.preventDefault()}
    >
      {verbs.map(({ verb, title, run }) => {
        const { Icon, label } = VERB_FACE[verb]
        return (
          <button
            key={verb}
            className={`va-btn${va.flash === verb ? ' flash' : ''}`}
            data-va-verb={verb}
            data-tip={title}
            aria-label={iconOnly ? title : undefined}
            onClick={() => {
              const payload = va.payload()
              if (!payload) return
              run(payload)
              va.flashVerb(verb)
            }}
          >
            <Icon />
            {!iconOnly && <span className="va-lbl">{t(label)}</span>}
          </button>
        )
      })}
      <button className="va-src" data-va-src aria-pressed={va.src} data-tip={srcTitle} onClick={va.toggleSrc}>
        {t('chrome.va.source')}
      </button>
    </div>
  )
}
