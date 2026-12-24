// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChildReportRow } from '@shared/protocol'
import { buildReportPrompt } from '../../transcript'
import type { UnifiedQueue } from './message-queue'
import type { UnavailableCheck } from './engine-unavailable'
import type { Carried, MessageDelivery } from './message-delivery'
import type { PeerLoopGuard } from './peer-loop-guard'
import { reportMessage, withRow } from './report-message'

interface Held {
  rows: ChildReportRow[]
  hops: number
  unshown: ChildReportRow[]
}

export interface ReportDeliveryDeps {
  queue: UnifiedQueue
  delivery: MessageDelivery
  loop: PeerLoopGuard
  parentOf: (childId: string) => string | undefined
  busy: (parentId: string) => boolean
  running: (parentId: string) => boolean
  unavailable: UnavailableCheck
}

export class ReportDelivery {
  private readonly held = new Map<string, Held>()
  private readonly sentThisTurn = new Set<string>()

  public constructor(private readonly deps: ReportDeliveryDeps) {}

  public async deliver(parentId: string, row: ChildReportRow, quiet: boolean): Promise<void> {
    if (this.deps.parentOf(row.childId) !== parentId) return
    const hops = this.deps.loop.outboundHops(row.childId)
    if (quiet) return this.hold(parentId, row, hops)
    const unavailable = this.deps.busy(parentId) ? undefined : await this.deps.unavailable(parentId)
    if (this.deps.parentOf(row.childId) === parentId) this.wake(parentId, row, hops, unavailable)
  }

  public deliverSend(parentId: string, row: ChildReportRow, inTurn: boolean, unavailable: string | undefined): Carried {
    if (inTurn) this.sentThisTurn.add(row.childId)
    return this.wake(parentId, row, this.deps.loop.outboundHops(row.childId), unavailable)
  }

  public tookSend(childId: string): boolean {
    return this.sentThisTurn.delete(childId)
  }

  private wake(parentId: string, row: ChildReportRow, hops: number, unavailable: string | undefined): Carried {
    const held = this.take(parentId)
    const rows = withRow(held?.rows ?? [], row)
    const allHops = Math.max(hops, held?.hops ?? 0)
    if (!this.deps.busy(parentId)) return this.deps.delivery.wake(parentId, reportMessage(rows, allHops), unavailable)
    for (const r of rows) this.deps.queue.enqueueReport(parentId, r, allHops)
    return { as: 'queued', why: unavailable }
  }

  public forPrompt(sessionId: string): string | undefined {
    this.showHeld(sessionId)
    const held = this.held.get(sessionId)
    if (!held) return undefined
    this.deps.loop.onPeerDelivered(sessionId, held.hops, false)
    return buildReportPrompt(held.rows, true)
  }

  public carried(sessionId: string): void {
    this.held.delete(sessionId)
  }

  public showHeld(parentId: string): void {
    const held = this.held.get(parentId)
    if (!held?.unshown.length || this.deps.running(parentId)) return
    this.held.set(parentId, { ...held, unshown: [] })
    this.deps.delivery.show(parentId, reportMessage(held.unshown, held.hops))
  }

  public dropRows(parentId: string, childId: string): void {
    this.deps.queue.dropReportRows(parentId, childId)
    const held = this.held.get(parentId)
    const others = (rows: ChildReportRow[]): ChildReportRow[] => rows.filter((r) => r.childId !== childId)
    if (held && others(held.rows).length) this.held.set(parentId, { ...held, rows: others(held.rows), unshown: others(held.unshown) })
    else this.held.delete(parentId)
  }

  public dropSession(sessionId: string): void {
    this.held.delete(sessionId)
    this.sentThisTurn.delete(sessionId)
  }

  private hold(parentId: string, row: ChildReportRow, hops: number): void {
    const was = this.held.get(parentId)
    const rows = withRow(was?.rows ?? [], row)
    this.held.set(parentId, { rows, hops: Math.max(was?.hops ?? 0, hops), unshown: withRow(was?.unshown ?? [], row) })
    this.showHeld(parentId)
  }

  private take(parentId: string): Held | undefined {
    const held = this.held.get(parentId)
    this.held.delete(parentId)
    return held
  }
}
