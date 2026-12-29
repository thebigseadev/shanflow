// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { DictationLang, DictationUnheard } from '@shared/protocol'
import { onDictationFeed } from '../../../store/slices/dictation'
import type { RichInputHandle } from '../RichInput'
import { MicError, openMic, type Mic } from './mic'
import { useHeldHeight } from './useHeldHeight'
import { endOpenRun, useRunPhase } from './useRunPhase'
import type { Wanted } from './useStart'

const api = window.api

export type DictPhase = 'off' | 'listening' | 'settling'
export type ListenOutcome = 'listening' | 'denied' | 'nomic' | 'cantrun' | 'calledoff'

export type DictatedField = Pick<RichInputHandle, 'getValue' | 'dictate'>

export interface Composer {
  rich: RefObject<DictatedField | null>
  cbarRef: RefObject<HTMLDivElement | null>
  text: string
  sync(): void
  onKey(e: KeyboardEvent<HTMLDivElement>): void
  onSend(): void
}

export function useListening(cx: Composer, onCut: (why: 'failed' | 'notsent' | DictationUnheard) => void) {
  const { phase, phaseRef, setPhase, listenUntil } = useRunPhase()
  const [ready, setReady] = useState(false)
  const mic = useRef<Mic | null>(null)
  const holdRow = useHeldHeight(cx.cbarRef, phase !== 'off')
  const heard = useRef(false)
  const heldSends = useRef<(() => void)[]>([])
  const latest = useRef(cx)
  const cut = useRef(onCut)
  useLayoutEffect(() => {
    latest.current = cx
    cut.current = onCut
  })

  const closeMic = (): void => {
    mic.current?.close()
    mic.current = null
  }
  const end = (run: 'heard' | 'dropped' | DictationUnheard): void => {
    latest.current.rich.current?.dictate({ end: run === 'dropped' ? 'drop' : 'keep' })
    latest.current.sync()
    setPhase('off')
    const sends = heldSends.current.splice(0)
    if (run === 'heard') sends.forEach((send) => send())
    else if (run !== 'dropped') cut.current(run === 'lastwords' && sends.length ? 'notsent' : run)
  }

  const stop = (): void => {
    if (phaseRef.current !== 'listening') return
    closeMic()
    setPhase('settling')
    void api.stopDictation()
  }
  const stopToSend = (): Promise<void> =>
    new Promise((resolve) => {
      heldSends.current.push(resolve)
      stop()
    })

  const cancel = (): void => {
    if (phaseRef.current === 'off') return
    closeMic()
    void api.cancelDictation()
    end('dropped')
  }

  const listen = async (lang: DictationLang, wanted: Wanted): Promise<ListenOutcome> => {
    await endOpenRun()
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
    listenUntil(stop)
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
        if (e.type === 'dictation.settled') return void (phaseRef.current === 'settling' && end(e.unheard ?? 'heard'))
        if (phaseRef.current === 'off') return
        cancel()
        cut.current('failed')
      }),
    []
  )
  useEffect(() => () => closeMic(), [])

  return { phase, phaseRef, ready, heard, latest, stop, stopToSend, cancel, listen }
}
