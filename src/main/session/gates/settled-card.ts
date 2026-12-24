// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { permissionRowId, type GateCancelReason, type PermissionAutoDenial, type PermissionRequest } from '@shared/protocol'
import type { QuestionAnchor, SettledCardEntry } from '../../ports'

const MAX_SHOWN = 500

const clip = (line: string): string => (line.length > MAX_SHOWN ? `${line.slice(0, MAX_SHOWN - 1)}…` : line)

function shownLine(text: string): string {
  const whole = text.trim()
  const cut = whole.indexOf('\n')
  return cut < 0 ? clip(whole) : `${clip(whole.slice(0, cut).trimEnd())} …`
}

function shownRequest(r: PermissionRequest): PermissionRequest {
  return {
    id: r.id,
    toolName: r.toolName,
    summary: shownLine(r.summary),
    detail: shownLine(r.detail),
    input: null,
    ...(r.approvalKind ? { approvalKind: r.approvalKind } : {}),
    ...(r.toolUseId ? { toolUseId: r.toolUseId } : {})
  }
}

export interface CardEnd {
  kind: 'denied' | 'cancelled'
  reason?: GateCancelReason | undefined
}

export const settledCardEntry = (request: PermissionRequest, end: CardEnd, anchor: QuestionAnchor): SettledCardEntry => ({
  at: Date.now(),
  ...anchor,
  card: { ...end, id: permissionRowId(request), request: shownRequest(request) }
})

export function autoDeniedEntry({ approvable: _live, ...denial }: PermissionAutoDenial, anchor: QuestionAnchor): SettledCardEntry {
  return { at: Date.now(), ...anchor, card: { kind: 'auto-denied', id: denial.toolUseId, denial } }
}
