// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { useOpenRequestRead, type OpenRequestRead } from './useOpenRequestRead'

export function useOpenRequest(sessionId: string | null, on: boolean): OpenRequestRead {
  return useOpenRequestRead(sessionId, on, useStore((s) => s.createdRequests))
}
