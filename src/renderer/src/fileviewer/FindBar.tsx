// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { FindResult } from '@shared/protocol'
import { FileFindBar } from '../components/FileFindBar'
import { trace } from '../components/lib/trace'
import { focusFindField, useFindTarget } from '../shortcuts/findTargets'

const log = trace('fileviewer')

export function FindBar({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<FindResult | null>(null)

  const loggedCount = useRef<string>('')

  useEffect(() => {
    log('find-open', { native: true })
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
    open: () => focusFindField(document.querySelector<HTMLInputElement>('.qo-find-input')),
    next: () => step(true),
    prev: () => step(false)
  })

  return (
    <FileFindBar
      query={query}
      count={{ cur: result?.activeMatchOrdinal ?? 0, total: result?.matches ?? 0 }}
      onQuery={search}
      onNext={() => step(true)}
      onPrev={() => step(false)}
      onClose={onClose}
    />
  )
}
