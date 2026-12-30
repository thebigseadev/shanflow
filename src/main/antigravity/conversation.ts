// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { AGY_ACP_ID_PREFIX } from '@shared/antigravity'
import type { StartTurnParams } from '../ports'

export type RunKind = 'turn' | 'clear' | 'compact' | 'remote' | 'add-dir'

export const newConversationId = (): string => randomUUID().replaceAll('-', '')

export const newAcpCid = (): string => `${AGY_ACP_ID_PREFIX}${newConversationId()}`

export function kindOf(prompt: string): RunKind {
  const t = prompt.trim()
  if (t === '/clear') return 'clear'
  if (/^\/add-dir(\s|$)/.test(t)) return 'add-dir'
  if (t === '/remote-control' || t.startsWith('/remote-control ')) return 'remote'
  return t === '/compact' || t.startsWith('/compact ') ? 'compact' : 'turn'
}

export function workspacesOf(p: Pick<StartTurnParams, 'cwd' | 'additionalDirectories'>): string[] {
  return [p.cwd, ...(p.additionalDirectories ?? []).filter((d) => d !== p.cwd && existsSync(d))]
}
