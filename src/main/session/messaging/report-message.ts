// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { ChildReportRow, Session } from '@shared/protocol'
import { sessionEngine } from '@shared/engines'
import { startTitle } from '@shared/nesting'
import { reportDisplay } from '../../transcript'
import type { QueuedMessage } from './queue-view'

type ReportFields = Pick<QueuedMessage, 'from' | 'fromId' | 'text'> & { report: ChildReportRow[] }

export function reportFields(rows: ChildReportRow[]): ReportFields {
  return { ...reportDisplay(rows), fromId: rows[0]?.childId ?? '', report: rows }
}

export function reportMessage(rows: ChildReportRow[], hops: number): Omit<QueuedMessage, 'seq'> {
  return { ...reportFields(rows), sendId: randomUUID(), hopsSinceUser: hops }
}

interface SentWords {
  title?: string | undefined
  needsResponse?: boolean | undefined
}

export function sentRow(from: Session, body: string, { title, needsResponse }: SentWords): ChildReportRow {
  return {
    childId: from.id,
    title: startTitle(from.title, 0),
    engine: sessionEngine(from),
    outcome: { kind: 'finished' },
    gist: body,
    sent: { ...(title && { subject: title }), ...(needsResponse && { needsResponse: true as const }) }
  }
}

export function withRow(rows: readonly ChildReportRow[], row: ChildReportRow): ChildReportRow[] {
  const at = row.sent ? -1 : rows.findIndex((r) => r.childId === row.childId && !r.sent)
  return at < 0 ? [...rows, row] : rows.map((r, i) => (i === at ? row : r))
}
