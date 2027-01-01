// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect } from 'react'

export function useReads(read: () => void): void {
  useEffect(() => {
    read()
    window.addEventListener('focus', read)
    return () => window.removeEventListener('focus', read)
  }, [read])
}

export function useRequestReads(kind: 'session' | 'project', id: string): () => void {
  const read = useCallback((): void => void window.api.refreshRequests(kind === 'session' ? { sessionId: id } : { projectId: id }), [kind, id])
  useReads(read)
  return read
}
