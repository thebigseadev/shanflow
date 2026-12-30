// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, HistoryItem, PlanStep } from '@shared/protocol'
import { settledItem, applyPlanUpdate, parseCarryFrame, promptItems, wakeTasksFromText, type UserHistoryItem } from '../transcript'
import type { SettledEntry } from '../ports'
import { AGY_IMPORTED_TURN, entriesByStep, isMainStep, itemIdsOf, renewedLineId, type LedgerEntry } from './item-ids'
import { mcpOutcome } from './normalize-events'
import type { ToolOutcome } from './step-cards'
import { CompactRunGate, viewOf, type StepView } from './steps'
import type { AgyTurnRecord } from './turn-record'
import type { StepFinal } from './step-types'

export interface ReplayCtx {
  cwd: string
  entries: readonly LedgerEntry[]
  records: readonly AgyTurnRecord[]
  answered?: readonly SettledEntry[] | undefined
  running?: true | undefined
  media?: ((path: string, itemId: string) => string) | undefined
}

export const STOPPED_UNEXPECTEDLY = 'Antigravity stopped unexpectedly.'

type WakeItem = Extract<HistoryItem, { kind: 'wake' }>

interface Group {
  anchor: string
  steps: StepFinal[]
  compact?: AgyTurnRecord | undefined
}

function groupsOf(steps: readonly StepFinal[], ctx: ReplayCtx, ids: Map<string, string>): Group[] {
  const byStep = entriesByStep(steps, ctx.entries)
  const compacts = ctx.records.filter((r) => r.kind === 'compact')
  const groups: Group[] = []
  for (const step of steps.filter(isMainStep)) {
    const view = viewOf(step, '', { cwd: '' }).kind
    const prompt = (view === 'user' || view === 'wake') && byStep.get(step.id)?.kind !== 'steer'
    const opened = prompt ? { anchor: byStep.get(step.id)?.anchor ?? step.id, steps: [] } : undefined
    const group = opened ?? (view === 'compactTrigger' ? compactGroup(ids.get(step.id) ?? step.id, compacts) : undefined)
    if (group || !groups.length) groups.push(group ?? { anchor: ids.get(step.id) ?? step.id, steps: [] })
    groups.at(-1)?.steps.push(step)
  }
  return groups
}

function compactGroup(anchor: string, compacts: AgyTurnRecord[]): Group {
  const base = anchor.slice(0, anchor.lastIndexOf(':'))
  const at = compacts.findIndex((r) => r.anchor === base)
  return { anchor, steps: [], compact: at < 0 ? undefined : compacts.splice(at, 1)[0] }
}

export function historyFromSteps(steps: readonly StepFinal[], ctx: ReplayCtx): HistoryItem[] {
  const ids = itemIdsOf(steps, ctx.entries)
  const byStep = entriesByStep(steps, ctx.entries)
  const groups = groupsOf(steps, ctx, ids)
  const gate = new CompactRunGate()
  const plan: Shared['plan'] = {}
  return groups.flatMap((group, i) => {
    const running = ctx.running === true && i === groups.length - 1
    return new GroupReplay(group, ctx, { ids, byStep, gate, running, plan }).items()
  })
}

interface Shared {
  ids: Map<string, string>
  byStep: Map<string, LedgerEntry>
  gate: CompactRunGate
  running: boolean
  plan: { steps?: PlanStep[] | undefined }
}

class GroupReplay {
  private readonly out: HistoryItem[] = []
  private readonly record: AgyTurnRecord | undefined
  private asked: SettledEntry[]
  private opened = false
  private planIdx = -1

  public constructor(
    private readonly group: Group,
    private readonly ctx: ReplayCtx,
    private readonly s: Shared
  ) {
    this.record = ctx.records.find((r) => r.anchor === group.anchor && r.kind === 'turn')
    this.asked = this.record ? (ctx.answered ?? []).filter((e) => e.turnId === this.record?.turnId) : []
  }

  private get ended(): boolean {
    return !this.s.running
  }

  public items(): HistoryItem[] {
    for (const step of this.group.steps) {
      const id = this.s.ids.get(step.id) ?? step.id
      this.add(step, id, this.s.gate.pass(step, viewOf(step, id, { cwd: this.ctx.cwd })))
    }
    this.answered()
    this.notice()
    this.stampWork()
    return this.out
  }

  private add(step: StepFinal, id: string, view: StepView): void {
    switch (view.kind) {
      case 'user':
        return this.user(step, view.text)
      case 'wake':
        return this.wake(step, view.text)
      case 'answer':
        return this.answer(step, id)
      case 'tool':
        return this.tool(step, view.card, view.outcome)
      case 'plan':
        return this.plan(view.args, view.ok, id)
      case 'compaction':
        return this.divider(id)
      default:
        return undefined
    }
  }

  private user(step: StepFinal, text: string): void {
    const entry = this.s.byStep.get(step.id)
    const anchor = entry?.anchor ?? this.group.anchor
    const opening = !this.opened
    const carried = entry?.kind === 'carry' ? parseCarryFrame(text) : undefined
    if (carried) return this.push({ kind: 'carried', id: anchor, ...carried })
    this.opened = true
    this.renewed(entry)
    const at = this.record ? { at: this.record.at } : {}
    const rows = promptItems(text, entry?.images ?? [], { id: anchor, at, anchor: opening ? anchor : undefined })
    const last = rows.at(-1)
    if (last && entry?.commandsUnasked) last.commandsUnasked = entry.commandsUnasked
    if (last && entry?.folderNotAdded) last.folderNotAdded = true
    for (const row of rows) this.push(row)
    if (opening) this.answeredFirst()
  }

  private wake(step: StepFinal, text: string): void {
    if (this.opened) return
    this.opened = true
    const entry = this.s.byStep.get(step.id)
    this.renewed(entry)
    this.push({ kind: 'wake', id: entry?.anchor ?? this.group.anchor, tasks: wakeTasksFromText(text) })
  }

  private renewed(entry: LedgerEntry | undefined): void {
    if (entry?.renewed) this.push({ kind: 'notice', id: renewedLineId(entry.anchor), notice: { kind: 'new-conversation' } })
  }

  private answer(step: StepFinal, id: string): void {
    if (step.status === 'ACTIVE' && this.ended) return
    if (step.thinking) this.push({ kind: 'thinking', id: `${id}#thinking`, text: step.thinking })
    if (step.text) this.push({ kind: 'assistant', id, text: step.text })
  }

  private tool(step: StepFinal, card: ActionCard, outcome: ToolOutcome | undefined): void {
    const done = step.tool && outcome ? mcpOutcome(step.tool, card.id, outcome) : outcome
    const shown = done?.imagePath !== undefined ? { ...done, output: this.ctx.media?.(done.imagePath, card.id) ?? done.imagePath } : done
    this.push(actionItem(card, settled(shown, this.ended)))
  }

  private plan(args: Record<string, unknown>, ok: boolean, id: string): void {
    const steps = ok ? applyPlanUpdate(this.s.plan.steps, args).steps : undefined
    if (!steps) return
    this.s.plan.steps = steps
    const cur = this.out[this.planIdx]
    if (cur?.kind === 'plan') cur.steps = steps
    else {
      this.planIdx = this.out.length
      this.push({ kind: 'plan', id: `${id}:plan`, steps })
    }
  }

  private divider(id: string): void {
    const found = this.ctx.records.find((r) => r.compaction?.stepItemId === id)?.compaction
    const initiator = found?.initiator ?? (this.s.gate.active ? 'manual' : 'auto-window')
    const facts = { initiator, ...(found?.preTokens !== undefined ? { preTokens: found.preTokens } : {}), ...(found?.postTokens !== undefined ? { postTokens: found.postTokens } : {}) }
    this.push({ kind: 'assistant', id, text: found?.summary ?? '', compact: facts })
  }

  private answeredFirst(): void {
    for (const e of this.asked) if (e.afterItemId === undefined) this.out.push(settledItem(e))
    this.asked = this.asked.filter((e) => e.afterItemId !== undefined)
  }

  private answered(afterItemId?: string): void {
    const due = (e: SettledEntry): boolean => afterItemId === undefined || e.afterItemId === afterItemId
    for (const e of this.asked) if (due(e)) this.out.push(settledItem(e))
    this.asked = this.asked.filter((e) => !due(e))
  }

  private notice(): void {
    const r = this.record ?? this.group.compact
    const id = `${this.group.anchor}:error`
    const stopped = { kind: 'failed' as const, failure: 'other' as const, message: STOPPED_UNEXPECTEDLY }
    if (r && (r.end === 'failed' || r.end === 'planLimit')) return this.push({ kind: 'notice', id, notice: r.failure ?? stopped })
    if (r?.end === 'interrupted') return this.push({ kind: 'notice', id: `${this.group.anchor}:stopped`, notice: { kind: 'stopped' } })
    if (r || !this.ended || !this.opened || this.imported()) return
    this.push({ kind: 'notice', id, notice: stopped })
  }

  private imported(): boolean {
    return this.ctx.entries.some((e) => e.anchor === this.group.anchor && e.turnId === AGY_IMPORTED_TURN)
  }

  private stampWork(): void {
    const r = this.record
    const row = this.out.filter((i): i is UserHistoryItem | WakeItem => i.kind === 'user' || i.kind === 'wake').at(-1)
    if (r && row) row.work = { durationMs: r.durationMs, tokens: r.tokens, model: r.model }
  }

  private push(item: HistoryItem): void {
    this.out.push(item)
    if (item.id !== undefined && item.kind !== 'question') this.answered(item.id)
  }
}

function settled(o: ToolOutcome | undefined, ended: boolean): ToolOutcome {
  if (o) return o
  return ended ? { status: 'error', resultLabel: 'interrupted' } : { status: 'running' }
}

function actionItem(card: ActionCard, o: ToolOutcome): HistoryItem {
  return {
    kind: 'action',
    id: card.id,
    card: { ...card, status: o.status, ...(o.resultLabel !== undefined ? { resultLabel: o.resultLabel } : {}), ...(o.images ? { images: o.images } : {}) },
    output: o.output ?? '',
    ...(o.diff ? { diff: o.diff } : {}),
    ...(o.sent ? { sent: o.sent } : {})
  }
}
