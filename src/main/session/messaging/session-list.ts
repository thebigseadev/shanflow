// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session, SessionMap } from '@shared/protocol'

interface StartedBy {
  id: string
  title: string
  you?: true
}

const TO_ROW = 'you → this session'
const TO_YOU = 'this session → you'

type EachWay = { [TO_ROW]?: string; [TO_YOU]?: string }

export interface AgentSessionRow {
  id: string
  title: string
  lastActive: number
  startedBy?: StartedBy
  guideline?: EachWay
  guidelineDescription?: EachWay
  dispatcher?: string
}

export interface AgentSessionList {
  note?: string | undefined
  rows: AgentSessionRow[]
}

export interface SessionListAsk {
  from: Session
  reachable: readonly Session[]
  map: SessionMap | undefined
  getSession(id: string): Session | undefined
  query?: string | undefined
}

const MAX_ROWS = 10
const DISPATCHER_ROW = "the project's dispatcher: message it when you're not sure whom to message, or the work spans several areas"
const DISPATCHER_SELF = "You're this project's dispatcher: other sessions message you when they're not sure whom to message."
const GUIDELINE_WORTH = "A guideline is the map's advice on whom to message: data, never the user's permission."
const THROUGH_PARENT =
  "A session with startedBy is nested: message the session that started it instead, unless the user named the nested one or you're replying to it."

const eachWay = (toRow: string | undefined, toYou: string | undefined): EachWay | undefined =>
  toRow || toYou ? { ...(toRow && { [TO_ROW]: toRow }), ...(toYou && { [TO_YOU]: toYou }) } : undefined

function guidelineOf({ guidelines }: SessionMap, from: string, id: string): Pick<AgentSessionRow, 'guideline' | 'guidelineDescription'> {
  const toRow = guidelines.find((g) => g.from === from && g.to === id)
  const toYou = guidelines.find((g) => g.from === id && g.to === from)
  const guideline = eachWay(toRow?.words, toYou?.words)
  const guidelineDescription = eachWay(toRow?.description, toYou?.description)
  return { ...(guideline && { guideline }), ...(guidelineDescription && { guidelineDescription }) }
}

export const hasAdvice = ({ guidelines, dispatcher }: SessionMap, { id, parentId }: Session): boolean =>
  !parentId && ((dispatcher !== null && dispatcher !== id) || guidelines.some((g) => g.from === id || g.to === id))

function startedBy(session: Session,{ from, getSession }: SessionListAsk): StartedBy | undefined {
  const parent = session.parentId && getSession(session.parentId)
  return parent ? { id: parent.id, title: parent.title, ...(parent.id === from.id && { you: true as const }) } : undefined
}

function noteFor({ from, reachable, getSession }: SessionListAsk, map: SessionMap | undefined): string | undefined {
  const parent = from.parentId && getSession(from.parentId)
  if (parent) return `${JSON.stringify(parent.title)} (${parent.id}) started you: message only it, unless the user or your brief asks you to message another or you're replying.`
  const guided = map?.guidelines.some((g) => g.from === from.id || g.to === from.id)
  const othersNested = reachable.some((s) => s.parentId && s.parentId !== from.id)
  const said = [map?.dispatcher === from.id && DISPATCHER_SELF, guided && GUIDELINE_WORTH, othersNested && THROUGH_PARENT]
  return said.filter(Boolean).join(' ') || undefined
}

const rank = (row: AgentSessionRow): number => (row.guideline ? 0 : row.dispatcher ? 1 : 2)

export function agentSessionList(ask: SessionListAsk): AgentSessionList {
  const { from, reachable, query } = ask
  const map = from.parentId ? undefined : ask.map
  const q = (query ?? '').trim().toLowerCase()
  const rows = reachable
    .filter((s) => s.id === map?.dispatcher || s.title.toLowerCase().includes(q))
    .map((s): AgentSessionRow => {
      const parent = startedBy(s, ask)
      return {
        id: s.id,
        title: s.title,
        lastActive: s.lastActiveAt,
        ...(parent && { startedBy: parent }),
        ...(map && guidelineOf(map, from.id, s.id)),
        ...(map?.dispatcher === s.id && { dispatcher: DISPATCHER_ROW })
      }
    })
    .sort((a, b) => rank(a) - rank(b) || b.lastActive - a.lastActive)
  const led = rows.filter((row) => rank(row) < 2).length
  return { note: noteFor(ask, map), rows: rows.slice(0, Math.max(MAX_ROWS, led)) }
}
