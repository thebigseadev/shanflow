// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PushFailure, PushFixRequest, PushFixResult } from '@shared/protocol'
import { copyText } from '../../lib/clipboard'
import { trace } from '../../lib/trace'

const tlog = trace('push')

export type PushNote = { kind: 'key-copied' } | { kind: 'device-code'; code: string }

export interface PushFlow {
  busy: boolean
  failure: PushFailure | null
  note: PushNote | null
  push(): Promise<boolean>
  fix(req: PushFixRequest): Promise<PushFixResult | null>
  dismiss(): void
}

interface FlowState {
  busy: boolean
  failure: PushFailure | null
  note: PushNote | null
}

const IDLE: FlowState = { busy: false, failure: null, note: null }

const thrown = (e: unknown): PushFixResult => ({
  kind: 'failed',
  failure: { reason: 'other', fixes: ['retry'], remote: 'origin', detail: e instanceof Error ? e.message : String(e) }
})

export function usePushFlow(sessionId: string | null, onSettled: () => void): PushFlow {
  const [state, setState] = useState<FlowState>(IDLE)
  const current = useRef(sessionId)

  useEffect(() => {
    current.current = sessionId
    setState(IDLE)
  }, [sessionId])

  const run = useCallback(
    async (call: (sid: string) => Promise<PushFixResult>): Promise<PushFixResult | null> => {
      const sid = sessionId
      if (!sid) return null
      setState((s) => ({ ...s, busy: true }))
      const r = await call(sid).catch(thrown)
      if (current.current !== sid) return null
      tlog({ kind: r.kind, reason: r.kind === 'failed' ? r.failure.reason : undefined })
      switch (r.kind) {
        case 'ok':
          setState(IDLE)
          onSettled()
          return r
        case 'failed':
          setState({ busy: false, failure: r.failure, note: null })
          onSettled()
          return r
        case 'ssh-key':
          await copyText(r.publicKey)
          setState((s) => ({ ...s, busy: false, note: { kind: 'key-copied' } }))
          return r
        case 'device-code':
          setState((s) => ({ ...s, note: { kind: 'device-code', code: r.code } }))
          void run((id) => window.api.runPushFix(id, { fix: 'github-sign-in-wait' }))
          return r
        case 'signed-in':
          setState((s) => ({ ...s, note: null }))
          void run((id) => window.api.pushBranch(id))
          return r
        default:
          setState((s) => ({ ...s, busy: false, note: r.kind === 'cancelled' ? null : s.note }))
          return r
      }
    },
    [sessionId, onSettled]
  )

  const push = useCallback(async () => (await run((sid) => window.api.pushBranch(sid)))?.kind === 'ok', [run])
  const fix = useCallback((req: PushFixRequest) => run((sid) => window.api.runPushFix(sid, req)), [run])
  const dismiss = useCallback(() => setState((s) => (s.busy ? s : IDLE)), [])

  return { ...state, push, fix, dismiss }
}
