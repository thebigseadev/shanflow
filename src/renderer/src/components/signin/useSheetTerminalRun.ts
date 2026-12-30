// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { OpenTerminalResult, UsageDimValue } from '@shared/protocol'
import { isWindowsPlatform } from '../lib/keyboard'
import { disposeHost, onTermExit, type TermGrid } from '../dock/terminal/termHosts'
import { useSignInAttempt } from './useSignInAttempt'

type StartFailure = Extract<OpenTerminalResult, { unavailable: true }>['reason']
export type StartTerminal = (grid: TermGrid) => Promise<OpenTerminalResult>

export interface SheetTerminalRun {
  arm(): void
  open(grid: TermGrid, start: StartTerminal, started: (terminalId: string | null, failure?: StartFailure) => void): void
  end(): void
}

export function useSheetTerminalRun(armed = false): SheetTerminalRun {
  const running = useRef<string | null>(null)
  const pending = useRef<'measuring' | 'spawning' | null>(armed ? 'measuring' : null)
  const live = useRef(true)
  const close = (): void => {
    const id = running.current
    running.current = null
    if (id !== null) closeTerminal(id)
  }
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      close()
    }
  }, [])
  return {
    arm: () => {
      close()
      pending.current = 'measuring'
    },
    open: (grid, start, started) => {
      if (pending.current !== 'measuring') return
      pending.current = 'spawning'
      void start(grid).then((res) => {
        const dropped = pending.current !== 'spawning' || !live.current
        pending.current = null
        if (dropped) return void ('terminalId' in res && closeTerminal(res.terminalId))
        if (!('terminalId' in res)) return started(null, res.reason)
        running.current = res.terminalId
        started(res.terminalId)
      })
    },
    end: () => {
      pending.current = null
      close()
    }
  }
}

function closeTerminal(terminalId: string): void {
  void window.api.closeTerminal(terminalId)
  disposeHost(terminalId)
}

export type SheetStep =
  | { at: 'before' }
  | { at: 'starting' }
  | { at: 'installing' | 'signing-in' | 'ended' | 'install-failed'; terminalId: string; grid: TermGrid }

export interface SheetSignIn {
  step: SheetStep
  start(): void
  run(grid: TermGrid): void
  cancel(): void
  manual: boolean
  toggleManual(): void
  noPowerShell: boolean
  cantOpen: boolean
}

export interface SheetSignInSpec {
  way: UsageDimValue<'way'>
  start: StartTerminal
  install?: { missing(): boolean; found(): Promise<boolean>; failed: number }
  check(exitCode: number | null): Promise<boolean>
  signedIn(): boolean
}

const FOUND_POLL_MS = 1500

export function useSheetSignIn(spec: SheetSignInSpec): SheetSignIn {
  const [step, setStep] = useState<SheetStep>({ at: 'before' })
  const [manual, setManual] = useState(false)
  const [noPowerShell, setNoPowerShell] = useState(false)
  const [cantOpen, setCantOpen] = useState(false)
  const attempt = useSignInAttempt(spec.signedIn)
  const term = useSheetTerminalRun()
  const moveOn = (at: 'signing-in' | 'ended' | 'install-failed', from?: SheetStep['at']): void =>
    setStep((s) => ('terminalId' in s && (from === undefined || s.at === from) ? { ...s, at } : s))

  const terminalId = 'terminalId' in step ? step.terminalId : null
  useEffect(() => {
    if (terminalId === null) return
    return onTermExit(terminalId, (code) => {
      if (spec.install && code === spec.install.failed) {
        attempt.end('install-failed')
        return moveOn('install-failed')
      }
      void spec.check(code).then((signedIn) => {
        attempt.end(signedIn ? 'ok' : 'failed')
        if (!signedIn) moveOn('ended')
      })
    })
  }, [terminalId, spec])

  const installing = step.at === 'installing'
  useEffect(() => {
    const { install } = spec
    if (!installing || !install) return
    const poll = setInterval(() => void install.found().then((found) => found && moveOn('signing-in', 'installing')), FOUND_POLL_MS)
    return () => clearInterval(poll)
  }, [installing, spec])

  return {
    step,
    manual,
    noPowerShell,
    cantOpen,
    toggleManual: () => setManual(!manual),
    start: () => {
      attempt.start(spec.way)
      setCantOpen(false)
      term.arm()
      setStep({ at: 'starting' })
    },
    run: (grid) => {
      const at = spec.install?.missing() ? 'installing' : 'signing-in'
      term.open(grid, spec.start, (id, failure) => {
        setNoPowerShell(failure === 'spawn-failed' && at === 'installing' && isWindowsPlatform())
        if (id !== null) return setStep({ at, terminalId: id, grid })
        attempt.end('failed')
        setStep({ at: 'before' })
        setManual(true)
        setCantOpen(true)
      })
    },
    cancel: () => {
      attempt.end('cancelled')
      term.end()
      setStep({ at: 'before' })
    }
  }
}
