// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FindResult } from '@shared/protocol'
import { isComposing } from '../components/lib/keyboard'
import { trace } from '../components/lib/trace'
import { ENTER, ESC, ownKeyTip } from '../components/lib/keyHint'
import { focusFindField, useFindTarget } from '../shortcuts/findTargets'
import { useT } from '../i18n'

const log = trace('fileviewer')

export function FindBar({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useT()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<FindResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const loggedCount = useRef<string>('')

  useEffect(() => {
    log('find-open', { native: true })
    inputRef.current?.focus()
    inputRef.current?.select()
    const off = window.api.onFindResult((r) => {
      const sig = `${r.matches}`
      if (loggedCount.current !== sig) {
        loggedCount.current = sig
        log('find-count', { total: r.matches })
      }
      setResult(r)
    })
    return () => {
      log('find-close')
      off()
      window.api.stopFindInPage()
    }
  }, [])

  function search(text: string): void {
    setQuery(text)
    loggedCount.current = ''
    if (text) {
      window.api.findInPage(text, { findNext: true })
    } else {
      setResult(null)
      window.api.stopFindInPage()
    }
  }

  function step(forward: boolean): void {
    if (query) {
      log('find-step', { forward })
      window.api.findInPage(query, { forward, findNext: false })
    }
  }

  useFindTarget({
    holds: () => true,
    isOpen: () => true,
    open: () => focusFindField(inputRef.current),
    next: () => step(true),
    prev: () => step(false)
  })

  function onKey(e: React.KeyboardEvent): void {
    if (e.defaultPrevented || isComposing(e)) return
    if (e.key === 'Enter') {
      e.preventDefault()
      step(!e.shiftKey)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  const count = query && result ? `${result.matches ? result.activeMatchOrdinal : 0}/${result.matches}` : ''

  return (
    <div className="fv-find-anchor no-drag">
      <div className="fv-find" role="search">
        <input
          ref={inputRef}
          className="fv-find-input"
          type="text"
          placeholder={t('files.find.placeholder')}
          aria-label={t('files.find.label')}
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={onKey}
        />
        {count && <span className="fv-find-count">{count}</span>}
        <button
          className="fv-find-btn"
          aria-label={t('files.find.prev.label')}
          data-tip={t('files.find.prev.tip')} {...ownKeyTip({ ...ENTER, shift: true })}
          onClick={() => step(false)}
        >
          <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
            <path d="m18 15-6-6-6 6" />
          </svg>
        </button>
        <button
          className="fv-find-btn"
          aria-label={t('files.find.next.label')}
          data-tip={t('files.find.next.tip')} {...ownKeyTip(ENTER)}
          onClick={() => step(true)}
        >
          <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <button className="fv-find-btn" aria-label={t('files.find.close.label')} data-tip={t('common.close')} {...ownKeyTip(ESC)} onClick={onClose}>
          <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>
  )
}
