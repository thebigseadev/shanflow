// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { RequestScope } from '@shared/protocol'

export function useRequestReads(kind: 'session' | 'project', id: string): void {
  useEffect(() => {
    const scope: RequestScope = kind === 'session' ? { sessionId: id } : { projectId: id }
    const read = (): void => void window.api.refreshRequests(scope)
    read()
    window.addEventListener('focus', read)
    return () => window.removeEventListener('focus', read)
  }, [kind, id])
}
