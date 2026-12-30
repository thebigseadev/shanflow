// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { StepFinal } from './step-types'

export type LedgerKind = 'prompt' | 'steer' | 'carry'

export const AGY_IMPORTED_TURN = 'agy-import'

export interface LedgerEntry {
  anchor: string
  kind: LedgerKind
  turnId: string
  clientMsgId?: string | undefined
  images?: string[] | undefined
  commandsUnasked?: PermissionMode | undefined
  folderNotAdded?: true | undefined
  renewed?: true | undefined
}

export const renewedLineId = (anchor: string): string => `${anchor}:new`

export type StepRef = Pick<StepFinal, 'id' | 'trajectoryId' | 'parentTrajectoryId' | 'index'>
type StepKindRef = Pick<StepFinal, 'parentTrajectoryId' | 'type' | 'source'>

export interface ItemBase {
  anchor: string
  index: number
}

export const isMainStep = (s: Pick<StepFinal, 'parentTrajectoryId'>): boolean => s.parentTrajectoryId === ''

export const isUserStep = (s: StepKindRef): boolean =>
  isMainStep(s) && s.type === 'TEXT_RESPONSE' && s.source === 'USER'

export const childItemId = (s: Pick<StepFinal, 'trajectoryId' | 'index'>): string => `${s.trajectoryId}:${s.index}`

export function itemIdOf(step: StepRef, base: ItemBase | undefined): string {
  if (!isMainStep(step)) return childItemId(step)
  return base ? `${base.anchor}:${step.index - base.index}` : step.id
}

export class ItemIds {
  private current: ItemBase | undefined

  public constructor(base?: ItemBase) {
    this.current = base
  }

  public get base(): ItemBase | undefined {
    return this.current
  }

  public rebase(step: StepRef, entry: LedgerEntry | undefined): string {
    this.current = { anchor: entry?.anchor ?? step.id, index: step.index }
    return this.current.anchor
  }

  public continueFrom(base: ItemBase): void {
    this.current = base
  }

  public id(step: StepRef): string {
    return itemIdOf(step, this.current)
  }
}

export function entriesByStep(steps: readonly StepFinal[], entries: readonly LedgerEntry[]): Map<string, LedgerEntry> {
  const out = new Map<string, LedgerEntry>()
  let n = 0
  for (const step of steps) {
    if (!isUserStep(step)) continue
    const entry = entries[n++]
    if (entry) out.set(step.id, entry)
  }
  return out
}

export function ordinalOf(entries: readonly LedgerEntry[], anchor: string): number | undefined {
  const at = entries.findIndex((e) => e.anchor === anchor)
  return at < 0 ? undefined : at
}

export function itemIdsOf(steps: readonly StepFinal[], entries: readonly LedgerEntry[]): Map<string, string> {
  const byStep = entriesByStep(steps, entries)
  const ids = new ItemIds()
  const out = new Map<string, string>()
  for (const step of steps) {
    out.set(step.id, isUserStep(step) ? `${ids.rebase(step, byStep.get(step.id))}:0` : ids.id(step))
  }
  return out
}
