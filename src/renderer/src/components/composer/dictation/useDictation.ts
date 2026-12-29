// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { DictationLang } from '@shared/protocol'
import { useStore } from '../../../store'
import type { DictateBox } from '../../../store/slices/dictation'
import { useT } from '../../../i18n'
import { guardedComposer, useFadingNote, useListeningGuards } from './listening-guards'
import { useListening, type Composer } from './useListening'
import { useStart, type Wanted } from './useStart'

export type { DictPhase } from './useListening'
export type DictCard = 'consent' | 'denied' | 'dlfail' | 'cantrun' | null
export type DictNote = 'nospeech' | 'limit' | 'nomic' | 'notready' | 'lastwords' | 'notsent' | null

const api = window.api

export function useDictation(cx: Composer, box: DictateBox, scope: string | null | undefined) {
  const t = useT()
  const model = useStore((s) => s.dictationModel)
  const request = useStore((s) => s.dictateRequest)
  const appLang: DictationLang = t.locale === 'vi' ? 'vi' : 'en'
  const [card, setCard] = useState<DictCard>(null)
  const [note, setNote] = useFadingNote(cx.text)
  const run = useListening(cx, (why) => (why === 'failed' ? setCard('cantrun') : setNote(why)))
  const { start, callOff } = useStart()
  const chordAt = useRef(0)

  const stop = (why: DictNote = null): void => {
    callOff()
    if (why && run.phaseRef.current === 'listening') setNote(why)
    run.stop()
  }
  const listen = async (wanted: Wanted): Promise<void> => {
    const outcome = await run.listen(useStore.getState().dictationLanguage ?? appLang, wanted)
    if (outcome === 'nomic') setNote('nomic')
    else if (outcome !== 'listening' && outcome !== 'calledoff') setCard(outcome)
  }
  const begin = async (wanted: Wanted): Promise<void> => {
    const m = await useStore.getState().loadDictationModel()
    if (!wanted()) return
    if (m.state === 'ready') return listen(wanted)
    setCard(m.state === 'unsupported' ? 'cantrun' : m.state === 'failed' ? 'dlfail' : 'consent')
  }
  const download = async (wanted: Wanted): Promise<void> => {
    const m = await useStore.getState().downloadDictationModel()
    if (!wanted()) return
    if (m.state === 'ready') return listen(wanted)
    if (m.state === 'failed') setCard('dlfail')
  }
  const turnOn = (): void => {
    setCard(null)
    void start(download)
  }
  const toggle = (): void => {
    if (run.phaseRef.current !== 'off') return stop()
    if (callOff()) return
    setNote(null)
    setCard(null)
    void start(begin)
  }
  const press = (at: number): void => {
    if (model?.state === 'downloading') return
    chordAt.current = at
    toggle()
  }

  useEffect(() => () => (callOff(), run.cancel(), setNote(null)), [scope])
  const first = useRef(request)
  useEffect(() => {
    if (request === first.current || request?.box !== box) return
    press(performance.now())
  }, [request])
  useListeningGuards({ phase: run.phase, ready: run.ready, heard: run.heard, box: cx.cbarRef, chordAt, stop })

  return {
    phase: run.phase,
    card,
    note,
    model,
    toggle: () => press(0),
    stop: () => stop(),
    turnOn,
    closeCard: () => setCard(null),
    retry: turnOn,
    cancelDownload: () => {
      callOff()
      void useStore.getState().cancelDictationDownload()
    },
    openSettings: () => void api.openMicrophoneSettings(),
    ...guardedComposer(cx, run.latest, run.phaseRef, { stop: run.stop, stopToSend: run.stopToSend, sent: () => setNote(null) })
  }
}

export type DictationVM = ReturnType<typeof useDictation>
