// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InlineDoc } from '@shared/protocol'
import { getT } from '../../i18n'

export interface AtRef {
  sessionId: string
  ref: string
  path: string
  line?: number | undefined
}

export async function docAtRef({ sessionId, ref, path }: AtRef): Promise<{ label: string; doc: InlineDoc } | null> {
  const text = await window.api.readFileAtRef(sessionId, ref, path).catch(() => getT()('review.diff.unreadable'))
  return text === null ? null : { label: `${path} · ${ref}`, doc: { id: `${ref}:${path}`, text } }
}
