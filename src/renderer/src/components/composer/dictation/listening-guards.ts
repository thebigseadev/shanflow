// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState, type KeyboardEvent, type RefObject } from 'react'
import { useEscape } from '../../lib/overlay/escape'
import { isCmdOrCtrl, isComposing } from '../../lib/keyboard'
import type { DictNote } from './useDictation'
import type { DictPhase } from './useListening'

const LIMIT_MS = 5 * 60_000
const NOTHING_HEARD_MS = 8_000
const HOLD_MS = 400
const NOTE_MS = 4_000
const CHORD_KEYS = ['d', 'shift', 'meta', 'control']
const MODIFIERS = ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock']

interface Guarded {
  phase: DictPhase
  ready: boolean
  heard: RefObject<boolean>
  chordAt: RefObject<number>
  stop(why?: DictNote): void
}

export function useListeningGuards({ phase, ready, heard, chordAt, stop }: Guarded): void {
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
      if (!(e.target as Element | null)?.closest?.('.composer-wrap')) stop()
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

export function useFadingNote(): [DictNote, (note: DictNote) => void] {
  const [note, setNote] = useState<DictNote>(null)
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(id)
  }, [note])
  return [note, setNote]
}

interface Composer {
  onKey(e: KeyboardEvent<HTMLDivElement>): void
  onSend(): void
}

const isChord = (e: KeyboardEvent): boolean => isCmdOrCtrl(e) && e.shiftKey && e.key.toLowerCase() === 'd'

export function guardedComposer(cx: Composer, latest: RefObject<Composer>, phase: RefObject<DictPhase>, run: { stop(): void; stopToSend(): Promise<void> }): Composer {
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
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
    if (phase.current === 'off') return cx.onSend()
    void run.stopToSend().then(() => latest.current.onSend())
  }
  return { onKey, onSend }
}
