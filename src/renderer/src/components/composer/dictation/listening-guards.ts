// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useEscape } from '../../lib/overlay/escape'
import { isCmdOrCtrl, isComposing } from '../../lib/keyboard'
import type { DictNote } from './useDictation'
import type { Composer, DictPhase } from './useListening'

const LIMIT_MS = 5 * 60_000
const NOTHING_HEARD_MS = 8_000
const HOLD_MS = 400
const NOTE_MS = 4_000
const LOST: DictNote[] = ['notready', 'lastwords', 'notsent']
const CHORD_KEYS = ['d', 'shift', 'meta', 'control']
const MODIFIERS = ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock']

interface Guarded {
  phase: DictPhase
  ready: boolean
  heard: RefObject<boolean>
  box: RefObject<HTMLElement | null>
  chordAt: RefObject<number>
  stop(why?: DictNote): void
}

export function useListeningGuards({ phase, ready, heard, box, chordAt, stop }: Guarded): void {
  useEscape(phase === 'listening', () => stop())
  useEffect(() => {
    if (phase !== 'listening' || !ready) return
    const quiet = setTimeout(() => void (heard.current || stop('nospeech')), NOTHING_HEARD_MS)
    return () => clearTimeout(quiet)
  }, [phase, ready])
  useEffect(() => {
    if (phase !== 'listening') return
    const cap = setTimeout(() => stop('limit'), LIMIT_MS)
    const away = (e: MouseEvent): void => {
      if (!box.current!.closest('.composer-wrap, .aside-foot')!.contains(e.target as Node)) stop()
    }
    document.addEventListener('mousedown', away, true)
    return () => {
      clearTimeout(cap)
      document.removeEventListener('mousedown', away, true)
    }
  }, [phase])
  useEffect(() => {
    const release = (e: globalThis.KeyboardEvent): void => {
      if (!chordAt.current || !CHORD_KEYS.includes(e.key.toLowerCase())) return
      const held = performance.now() - chordAt.current > HOLD_MS
      chordAt.current = 0
      if (held) stop()
    }
    window.addEventListener('keyup', release)
    return () => window.removeEventListener('keyup', release)
  }, [])
}

export function useFadingNote(draft: string): [DictNote, (note: DictNote) => void] {
  const [note, setNote] = useState<DictNote>(null)
  const shownOver = useRef(draft)
  const fading = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fade = (): void => {
    if (!fading.current) fading.current = setTimeout(() => setNote(null), NOTE_MS)
  }
  useEffect(() => {
    if (!note) return
    shownOver.current = draft
    if (!LOST.includes(note)) fade()
    return () => {
      clearTimeout(fading.current)
      fading.current = undefined
    }
  }, [note])
  useEffect(() => {
    if (note && draft !== shownOver.current) fade()
  }, [draft])
  return [note, setNote]
}

const isChord = (e: KeyboardEvent): boolean => isCmdOrCtrl(e) && e.shiftKey && e.key.toLowerCase() === 'd'

interface Run {
  stop(): void
  stopToSend(): Promise<void>
  sent(): void
}

export function guardedComposer(cx: Composer, latest: RefObject<Composer>, phase: RefObject<DictPhase>, run: Run): Pick<Composer, 'onKey' | 'onSend'> {
  const send = (act: () => void): void => {
    act()
    if (!cx.rich.current?.getValue().text) run.sent()
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (phase.current === 'off' && e.key === 'Enter') return send(() => cx.onKey(e))
    if (phase.current === 'off' || isComposing(e) || isChord(e)) return cx.onKey(e)
    if (e.key === 'Escape' && phase.current === 'listening') {
      e.preventDefault()
      run.stop()
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      const target = e.currentTarget
      const init = { key: 'Enter', metaKey: e.metaKey, ctrlKey: e.ctrlKey, bubbles: true, cancelable: true }
      void run.stopToSend().then(() => target.dispatchEvent(new globalThis.KeyboardEvent('keydown', init)))
      return
    }
    if (!MODIFIERS.includes(e.key)) run.stop()
    cx.onKey(e)
  }
  const onSend = (): void => {
    if (phase.current === 'off') return send(cx.onSend)
    void run.stopToSend().then(() => send(() => latest.current.onSend()))
  }
  return { onKey, onSend }
}
