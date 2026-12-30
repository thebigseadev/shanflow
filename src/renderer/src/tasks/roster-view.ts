// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, SessionTask, WorkflowPlan } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import type { ThreadItem } from '../store/thread-types'
import { topLevelAgents, type SubAgentInfo } from './roster-agents'
import { planFor, userTurnCount, type TaskMap, type WorkflowPlanMap } from './task-fold'
import { isStoppedByUser, isTaskLive } from './task-status'
import { taskKind, taskKindLabel, type TaskKind } from './task-kind'
import { phaseReading } from './workflow-progress'
import { agentEngine } from './task-engine'
import { taskSaid } from './task-said'
import { getT } from '../i18n'

export type RosterFilter = 'all' | 'agent' | 'command' | 'monitor' | 'workflow'
export type Species = Exclude<RosterFilter, 'all'>

export type RosterToken = 'live' | 'watch' | 'done' | 'fail' | 'stopped'

export interface RosterRow {
  info: SubAgentInfo
  kind: TaskKind
  subject: string
  mono: 'subject' | 'predicate' | undefined
  predicate: string | undefined
  token: RosterToken
  askedInThread: boolean
  outliving: Outliving | undefined
  engine: AgentEngine | undefined
}

export interface Outliving {
  label: string
  mono: boolean
  count: number
  since: number | undefined
}

function outliving(info: SubAgentInfo): Outliving | undefined {
  if (info.status === 'run') return undefined
  const running = (info.owned ?? []).filter(isTaskLive)
  if (running.length === 0) return undefined
  const only = running.length === 1 ? running[0] : undefined
  const since = info.live?.startedAt ?? Math.min(...running.map((t) => t.startedAt ?? Infinity))
  return {
    label: only ? (only.command ?? only.description) : getT()('files.task.count', { count: running.length }),
    mono: only?.command !== undefined,
    count: running.length,
    since: Number.isFinite(since) ? since : undefined
  }
}

export function rowAriaLabel(row: RosterRow): string {
  const t = getT()
  const o = row.outliving
  const state = !o
    ? t('files.task.row.token', { token: row.token })
    : t('files.task.row.outliving', { count: o.count, label: o.label })
  const asked = row.askedInThread ? 'yes' : 'no'
  const kind = row.engine ? t('thread.subAgentOn', { engine: ENGINE_NAME[row.engine] }) : taskKindLabel(row.kind)
  return t('files.task.row.aria', { kind, subject: row.subject, state, asked })
}

function rowToken(info: SubAgentInfo, kind: TaskKind, outlive: Outliving | undefined): RosterToken {
  if (info.status === 'run') return kind === 'monitor' ? 'watch' : 'live'
  if (outlive) return 'live'
  if (info.status === 'fail') return isStoppedByUser(info.live) ? 'stopped' : 'fail'
  return 'done'
}

function workflowPredicate(t: SessionTask | undefined, plan: WorkflowPlan | undefined): string | undefined {
  const phase = phaseReading(t, plan?.phases ?? [])
  const agents = t?.workflowAgents?.length
  const parts = [phase, agents ? getT()('files.task.agentCount', { count: agents }) : undefined].filter(Boolean)
  return parts.length ? parts.join(' · ') : t?.summary
}

function rowSubject(info: SubAgentInfo, kind: TaskKind): string {
  if (kind === 'workflow') return info.live?.workflowName ?? info.task
  return info.task
}

function agentPredicate(info: SubAgentInfo, doing: string | undefined): string | undefined {
  if (!info.type || agentEngine(info.live, info.tool, info.type)) return doing
  return info.status === 'run' && doing ? `${info.type} · ${doing}` : info.type
}

function commandLines(info: SubAgentInfo): Pick<RosterRow, 'mono' | 'predicate'> {
  const command = info.live?.command
  if (command === undefined) return { mono: undefined, predicate: undefined }
  if (command === info.task) return { mono: 'subject', predicate: info.live?.commandGloss }
  return { mono: 'predicate', predicate: command }
}

function rowPredicate(info: SubAgentInfo, kind: TaskKind, plan: WorkflowPlan | undefined): string | undefined {
  const t = info.live
  if (kind === 'workflow') return workflowPredicate(t, plan)
  const doing = t?.summary && taskSaid(t.summary)
  return kind === 'monitor' ? doing : agentPredicate(info, doing)
}

export function rosterRows(
  agents: SubAgentInfo[],
  plans: Record<string, WorkflowPlan> | undefined,
  askedIds: ReadonlySet<string>
): RosterRow[] {
  return agents.map((info) => {
    const kind = taskKind(info.live, info.tool)
    const plan = planFor(plans, info.taskId, info.live)
    const outlive = outliving(info)
    return {
      info,
      kind,
      subject: rowSubject(info, kind),
      ...(kind === 'command'
        ? commandLines(info)
        : { mono: undefined, predicate: rowPredicate(info, kind, plan) }),
      token: rowToken(info, kind, outlive),
      askedInThread:
        askedIds.has(info.taskId) || (info.live != null && askedIds.has(info.live.taskId)),
      outliving: outlive,
      engine: agentEngine(info.live, info.tool, info.type)
    }
  })
}

export function matchesFilter(kind: TaskKind, filter: RosterFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'agent') return kind === 'subagent' || kind === 'remote'
  return kind === filter
}

export function rosterGroups(
  rows: RosterRow[],
  currentTurn: number,
  carried: ReadonlySet<string>
): { current: RosterRow[]; previous: RosterRow[] } {
  const isCurrent = (r: RosterRow): boolean =>
    r.info.turn >= currentTurn || isLiveRow(r) || carried.has(r.info.taskId)
  return { current: rows.filter(isCurrent), previous: rows.filter((r) => !isCurrent(r)) }
}

export function isLiveRow(row: RosterRow): boolean {
  return row.token === 'live' || row.token === 'watch'
}

function lastUpdate(a: SubAgentInfo): number {
  return Math.max(0, ...[a.live, ...(a.owned ?? [])].map((t) => t?.updatedAt ?? 0))
}

export function orderAgents(agents: SubAgentInfo[]): SubAgentInfo[] {
  return agents
    .map((agent, order) => ({ agent, order, at: lastUpdate(agent) }))
    .sort((a, b) => b.at - a.at || b.order - a.order)
    .map(({ agent }) => agent)
}

export function holdOrder(agents: SubAgentInfo[], held: readonly string[] | undefined): SubAgentInfo[] {
  if (!held) return agents
  const seat = (a: SubAgentInfo): number => held.indexOf(a.taskId)
  return [...agents].sort((a, b) => seat(a) - seat(b))
}

const rosterByThread = new WeakMap<ThreadItem[], ThreadItem[]>()

export function rosterItems(items: ThreadItem[] | undefined): ThreadItem[] {
  if (!items) return []
  let roster = rosterByThread.get(items)
  if (!roster) {
    roster = items.filter(
      (i) =>
        i.role === 'user' ||
        (i.role === 'action' && i.card.kind === 'task') ||
        (i.role === 'permission' && i.status === 'pending')
    )
    rosterByThread.set(items, roster)
  }
  return roster
}

function askedAgentIds(items: readonly ThreadItem[]): Set<string> {
  return new Set(items.flatMap((i) => (i.role === 'permission' && i.request.agentId ? [i.request.agentId] : [])))
}

export interface CarriedRows {
  turn: number
  ids: ReadonlySet<string>
}

export function carryOver(prev: CarriedRows, rows: RosterRow[], currentTurn: number): CarriedRows {
  const kept = prev.turn === currentTurn ? prev.ids : new Set<string>()
  const fresh = rows.filter((r) => isLiveRow(r) && r.info.turn < currentTurn && !kept.has(r.info.taskId))
  if (kept === prev.ids && fresh.length === 0) return prev
  return { turn: currentTurn, ids: new Set([...kept, ...fresh.map((r) => r.info.taskId)]) }
}

export interface RosterSource {
  items: ThreadItem[]
  runs: Record<string, ThreadItem[]>
  tasks: TaskMap | undefined
  plans: WorkflowPlanMap | undefined
}

export interface RosterView {
  agents: SubAgentInfo[]
  rows: RosterRow[]
  running: number
  groups: { current: RosterRow[]; previous: RosterRow[] }
  carried: CarriedRows
}

export function deriveRoster(
  source: RosterSource,
  view: { held: readonly string[] | undefined; filter: ReadonlySet<Species>; carried: CarriedRows }
): RosterView {
  const currentTurn = userTurnCount(source.items)
  const agents = orderAgents(topLevelAgents(source.items, source.runs, source.tasks))
  const rows = rosterRows(holdOrder(agents, view.held), source.plans, askedAgentIds(source.items))
  const shown = rows.filter((r) => view.filter.size === 0 || [...view.filter].some((sp) => matchesFilter(r.kind, sp)))
  const carried = carryOver(view.carried, rows, currentTurn)
  return { agents, rows, running: rows.filter(isLiveRow).length, groups: rosterGroups(shown, currentTurn, carried.ids), carried }
}
