// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { DictationLang } from '@shared/protocol'
import { onDictationFeed } from '../../../store/slices/dictation'
import type { RichInputHandle } from '../RichInput'
import { MicError, openMic, type Mic } from './mic'
import { useHeldHeight } from './useHeldHeight'
import type { Wanted } from './useStart'

const api = window.api

export type DictPhase = 'off' | 'listening' | 'settling'
export type ListenOutcome = 'listening' | 'denied' | 'nomic' | 'cantrun' | 'calledoff'

export interface Composer {
  rich: RefObject<RichInputHandle | null>
  cbarRef: RefObject<HTMLDivElement | null>
  sync(): void
  onKey(e: KeyboardEvent<HTMLDivElement>): void
  onSend(): void
}

export function useListening(cx: Composer, onFailed: () => void) {
  const [phase, setPhaseState] = useState<DictPhase>('off')
  const [ready, setReady] = useState(false)
  const phaseRef = useRef<DictPhase>('off')
  const mic = useRef<Mic | null>(null)
  const holdRow = useHeldHeight(cx.cbarRef, phase !== 'off')
  const heard = useRef(false)
  const settled = useRef<(() => void) | null>(null)
  const latest = useRef(cx)
  const failed = useRef(onFailed)
  useLayoutEffect(() => {
    latest.current = cx
    failed.current = onFailed
  })

  const setPhase = (p: DictPhase): void => {
    phaseRef.current = p
    setPhaseState(p)
  }
  const closeMic = (): void => {
    mic.current?.close()
    mic.current = null
  }
  const end = (words: 'keep' | 'drop', allHeard = false): void => {
    latest.current.rich.current?.dictate({ end: words })
    latest.current.sync()
    setPhase('off')
    if (allHeard) settled.current?.()
    settled.current = null
  }

  const stop = (): Promise<void> => {
    if (phaseRef.current === 'off') return Promise.resolve()
    return new Promise((resolve) => {
      const prior = settled.current
      settled.current = () => (prior?.(), resolve())
      if (phaseRef.current === 'settling') return
      closeMic()
      setPhase('settling')
      void api.stopDictation()
    })
  }

  const cancel = (): void => {
    if (phaseRef.current === 'off') return
    closeMic()
    void api.cancelDictation()
    end('drop')
  }

  const listen = async (lang: DictationLang, wanted: Wanted): Promise<ListenOutcome> => {
    const allowed = await api.askMicrophone()
    if (!wanted()) return 'calledoff'
    if (!allowed) return 'denied'
    heard.current = false
    setReady(false)
    let opened: Mic
    try {
      await api.startDictation(lang)
      if (!wanted()) return 'calledoff'
      opened = await openMic((samples) => void api.dictationAudio(samples))
    } catch (err) {
      if (!wanted()) return 'calledoff'
      void api.cancelDictation()
      if (!(err instanceof MicError)) return 'cantrun'
      return err.kind === 'denied' ? 'denied' : 'nomic'
    }
    if (!wanted()) {
      opened.close()
      return 'calledoff'
    }
    mic.current = opened
    holdRow()
    setPhase('listening')
    return 'listening'
  }

  useEffect(
    () =>
      onDictationFeed((e) => {
        if (e.type === 'dictation.text') {
          if (phaseRef.current === 'off') return
          if (e.text) heard.current = true
          latest.current.rich.current?.dictate({ text: e.text, final: e.final })
          return latest.current.sync()
        }
        if (e.type === 'dictation.ready') return setReady(true)
        if (e.type === 'dictation.settled') return void (phaseRef.current === 'settling' && end('keep', !e.unheard))
        if (phaseRef.current === 'off') return
        cancel()
        failed.current()
      }),
    []
  )
  useEffect(() => () => closeMic(), [])

  return { phase, phaseRef, ready, heard, latest, stop, cancel, listen }
}
