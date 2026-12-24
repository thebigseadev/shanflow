// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { CreatedRequests, OpenRequest } from '@shared/protocol'

export interface OpenRequestRead {
  request: OpenRequest | null
  asking: boolean
}

export function useOpenRequestRead(sessionId: string | null, on: boolean, list?: CreatedRequests): OpenRequestRead {
  const [answer, setAnswer] = useState<{ sessionId: string; request: OpenRequest | null } | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    if (on) setAnswer(null)
  }, [sessionId, on])

  useEffect(() => {
    if (!sessionId || !on) return
    const mine = ++latest.current
    const land = (request: OpenRequest | null): void => {
      if (mine === latest.current) setAnswer({ sessionId, request })
    }
    window.api.openRequest(sessionId).then(land, () => land(null))
  }, [sessionId, on, list])

  const here = answer?.sessionId === sessionId ? answer : null
  return { request: here?.request ?? null, asking: !here }
}
