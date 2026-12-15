// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { SPEECH_LANGUAGES, speechLanguageEntry, type SpeechLanguageOption } from '@shared/speech'
import { Check } from '../icons'
import { useDropdown } from '../composer/useDropdown'
import { FilterField } from './FilterField'
import { useEscape } from './overlay/escape'

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function matchesLanguage(lang: SpeechLanguageOption, query: string): boolean {
  if (!query) return true
  const q = fold(query)
  return (
    fold(lang.label).includes(q) ||
    fold(lang.nativeLabel).includes(q) ||
    fold(lang.code).includes(q) ||
    fold(lang.badge).includes(q)
  )
}

export function VoiceLanguageMenu({
  value,
  onSelect,
  onClose,
  style,
  title = 'Voice language',
  menuRef
}: {
  value: string
  onSelect: (code: string) => void
  onClose: () => void
  style: CSSProperties
  title?: string
  menuRef?: RefObject<HTMLDivElement | null>
}) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    const trimmed = query.trim()
    return SPEECH_LANGUAGES.filter((lang) => matchesLanguage(lang, trimmed))
  }, [query])

  useEffect(() => {
    const idx = filtered.findIndex((l) => l.code === value)
    setCursor(idx >= 0 ? idx : 0)
  }, [filtered, value])

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const row = listRef.current?.children[cursor] as HTMLElement | undefined
    row?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (filtered.length > 0) setCursor((i) => (i + 1) % filtered.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filtered.length > 0) setCursor((i) => (i - 1 + filtered.length) % filtered.length)
    } else if (e.key === 'Enter') {
      const hit = filtered[cursor]
      if (!hit) return
      e.preventDefault()
      onSelect(hit.code)
      onClose()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (query) setQuery('')
      else onClose()
    }
  }

  return (
    <div
      ref={menuRef}
      className="pill-dropdown cmenu-voice"
      role="menu"
      aria-label={title}
      style={style}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {title && <div className="voice-pop-head">{title}</div>}
      <div className="voice-pop-search">
        <FilterField
          ref={inputRef}
          icon
          placeholder="Search language…"
          aria-label="Search voice language"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onClear={() => setQuery('')}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div ref={listRef} className="voice-lang-list" role="radiogroup" aria-label="Voice languages">
        {filtered.length === 0 ? (
          <div className="voice-lang-empty">No matching language</div>
        ) : (
          filtered.map((lang, idx) => {
            const active = lang.code === value
            const highlighted = idx === cursor
            return (
              <button
                key={lang.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`voice-lang-row${active ? ' on' : ''}${highlighted ? ' hi' : ''}`}
                onMouseEnter={() => setCursor(idx)}
                onClick={() => {
                  onSelect(lang.code)
                  onClose()
                }}
              >
                <span className="voice-lang-badge">{lang.badge}</span>
                <span className="voice-lang-name">{lang.nativeLabel}</span>
                {lang.nativeLabel !== lang.label && <span className="voice-lang-sub">{lang.label}</span>}
                <span className="voice-lang-tick" aria-hidden="true">
                  {active && <Check />}
                </span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

export function VoiceLanguageSelect({
  value,
  onChange,
  ariaLabel = 'Voice language'
}: {
  value: string
  onChange: (code: string) => void
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const { triggerRef, style } = useDropdown(open, 260)

  useEscape(open, () => setOpen(false))

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onWheel = (e: Event): void => {
      const target = e.target as Node | null
      if (target && menuRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown, true)
    window.addEventListener('resize', onWheel)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      window.removeEventListener('resize', onWheel)
    }
  }, [open, triggerRef])

  const entry = speechLanguageEntry(value)
  const displayLabel =
    entry.nativeLabel === entry.label ? entry.label : `${entry.nativeLabel} (${entry.label})`

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="cascade-pick voice-lang-select-btn"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="voice-lang-select-label">{displayLabel}</span>
      </button>
      {open &&
        style &&
        createPortal(
          <VoiceLanguageMenu
            menuRef={menuRef}
            value={value}
            onSelect={onChange}
            onClose={() => setOpen(false)}
            style={style}
          />,
          document.body
        )}
    </>
  )
}
