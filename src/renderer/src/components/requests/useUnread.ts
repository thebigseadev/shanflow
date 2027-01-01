// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useState } from 'react'
import type { CreatedRequest, RequestsUnread, SignedOutHost } from '@shared/protocol'
import { useStore } from '../../store'
import { useReads } from './useRequestReads'

export interface Unread extends SignedOutHost {
  why: RequestsUnread
}

export function useUnread(rows: readonly CreatedRequest[]): Unread | null {
  const unread = useStore((s) => s.createdRequests.unread)
  for (const { host, url, state } of rows) {
    const hostname = new URL(url).host
    const why = unread[hostname]
    if (why && state !== 'merged') return { host, hostname, why }
  }
  return null
}

export function useBranchUnread(sessionId: string, on: boolean): { unread: Unread | null; read: () => void } {
  const branch = useStore((s) => s.branches[sessionId])
  const [answer, setAnswer] = useState<{ branch: string | null | undefined; out: SignedOutHost | null } | null>(null)
  const read = useCallback(() => {
    if (on) void window.api.branchSignedOut(sessionId).then((out) => setAnswer({ branch, out }))
  }, [sessionId, on, branch])
  useReads(read)
  const out = on && answer?.branch === branch ? answer?.out : null
  return { unread: out ? { ...out, why: 'signed-out' } : null, read }
}
