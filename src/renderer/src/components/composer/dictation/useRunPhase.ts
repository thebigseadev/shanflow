// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { DictPhase } from './useListening'

let endOpen: (() => Promise<void>) | null = null

export const endOpenRun = async (): Promise<void> => endOpen?.()

export function useRunPhase() {
  const [phase, setPhaseState] = useState<DictPhase>('off')
  const phaseRef = useRef<DictPhase>('off')
  const waiting = useRef<(() => void)[]>([])

  const setPhase = (p: DictPhase): void => {
    phaseRef.current = p
    setPhaseState(p)
    if (p !== 'off') return
    endOpen = null
    waiting.current.splice(0).forEach((done) => done())
  }
  const listenUntil = (stop: () => void): void => {
    setPhase('listening')
    endOpen = () =>
      new Promise((done) => {
        waiting.current.push(done)
        stop()
      })
  }
  return { phase, phaseRef, setPhase, listenUntil }
}
