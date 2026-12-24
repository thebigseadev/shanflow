// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, HistoryItem, QuestionAnswer } from '@shared/protocol'
import { isSessionStart } from '@shared/tool-kind'
import {
  settledItem,
  isTaskNotification,
  promptItems,
  wakeTasksFromText,
  type UserHistoryItem
} from '../transcript'
import type { AnsweredQuestionEntry, SettledEntry } from '../ports'
import { isAsyncQuestion, RepliedQuestions } from './async-questions'
import { foldCarried } from './carry-fold'
import { cardsFor, completionsFor, type ItemCompletion } from './cards'
import { terminalNotice } from './terminal-notice'
import type { SpawnItem } from './features'
import type { TurnWorkRecord } from './m3-seams'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { Turn } from './server/protocol/v2/Turn'
import type { UserInput } from './server/protocol/v2/UserInput'
import { spawnedBy, spawnTitle, subAgentCard, subAgentOutcomes } from './subagent-cards'
import { withTurnPlan, workStamp } from './turn-work'
import { isContinuation, isEnvelope, isOwnReply, promptImages, textOf, type UserMessage } from './user-messages'

export interface ReplayCtx {
  cwd: string
  partials: Record<string, string>
  child?: true | undefined
  childOutcomes?: ReadonlyMap<string, ItemCompletion> | undefined
  work?: Readonly<Record<string, TurnWorkRecord>> | undefined
  answered?: ReadonlyMap<string, SettledEntry[]> | undefined
  asyncSettled?: ReadonlyMap<string, AnsweredQuestionEntry> | undefined
}

export function answeredByTurn(entries: SettledEntry[]): Map<string, SettledEntry[]> {
  const out = new Map<string, SettledEntry[]>()
  for (const e of entries) if (e.turnId !== undefined) out.set(e.turnId, [...(out.get(e.turnId) ?? []), e])
  return out
}

interface SpawnRows {
  readonly outcomes: ReadonlyMap<string, ItemCompletion>
  readonly shown: Set<string>
}

export function partialKey(codexTurnId: string, itemId: string): string {
  return `${codexTurnId}:${itemId}`
}

export function historyFromTurns(turns: Turn[], ctx: ReplayCtx): HistoryItem[] {
  const spawns: SpawnRows = { outcomes: subAgentOutcomes(turns), shown: new Set() }
  const { carried, rest } = ctx.child ? { carried: [], rest: turns } : foldCarried(turns)
  const groups = ctx.child ? rest.map((turn) => [turn]) : continuationGroups(rest)
  const questions = new RepliedQuestions(ctx.asyncSettled)
  return [...carried, ...groups.flatMap((group) => new TurnReplay(group, ctx, spawns, questions).items())]
}

export function continuationGroups(turns: Turn[]): Turn[][] {
  const groups: Turn[][] = []
  for (const turn of turns) {
    const group = groups[groups.length - 1]
    if (group && isContinuation(turn) && !isCompactTurn(turn)) group.push({ ...turn, items: turn.items.filter((i) => !isEnvelope(i)) })
    else groups.push([turn])
  }
  return groups
}

class TurnReplay {
  private readonly out: HistoryItem[] = []

  public constructor(
    private readonly turns: Turn[],
    private readonly ctx: ReplayCtx,
    private readonly spawns: SpawnRows,
    private readonly questions: RepliedQuestions
  ) {}

  public items(): HistoryItem[] {
    const last = this.turns.at(-1)
    for (const turn of this.turns) {
      let asked = this.ctx.child ? [] : (this.ctx.answered?.get(turn.id) ?? [])
      for (const item of promptFirst(turn.items)) {
        this.add(item, turn)
        asked = this.answered(asked, item.id)
      }
      for (const [id, text] of this.partials(turn)) this.assistant(id, text)
      this.answered(asked)
      if (turn === last || turn.error?.codexErrorInfo === 'usageLimitExceeded') this.notice(turn)
    }
    if (!this.ctx.child) this.stampWork()
    return withTurnPlan(this.out, this.turns, this.ctx.work)
  }

  private notice(turn: Turn): void {
    if (this.ctx.child) return
    const row = terminalNotice(turn)
    if (row && (row.notice.kind !== 'stopped' || turn.items.length)) this.push({ kind: 'notice', ...row })
  }

  private stampWork(): void {
    const prompt = this.out.filter((item): item is UserHistoryItem => item.kind === 'user').at(-1)
    const work = prompt && workStamp(this.ctx.work, this.turns)
    if (work) prompt.work = work
  }

  private add(item: ThreadItem, turn: Turn): void {
    switch (item.type) {
      case 'userMessage':
        return this.ctx.child ? undefined : this.userMessage(item, turn)
      case 'agentMessage':
        return isAsyncQuestion(item) && !this.ctx.child
          ? this.push(this.questions.asked(item))
          : this.assistant(item.id, item.text)
      case 'reasoning':
        return this.thinking(item.id, item.summary.join('\n\n'))
      case 'contextCompaction':
        return this.ctx.child ? undefined : this.divider(item.id, turn)
      case 'subAgentActivity':
      case 'collabAgentToolCall':
        return this.spawnRows(item, turn)
      default:
        return this.actions(item, turn)
    }
  }

  private userMessage(item: UserMessage, turn: Turn): void {
    const text = textOf(item.content)
    if (isTaskNotification(text)) return isPrompt(item, turn) ? this.push({ kind: 'wake', id: turn.id, tasks: wakeTasksFromText(text) }) : undefined
    const answer = isOwnReply(item) ? this.questions.replied(text) : undefined
    this.prompt(item.content, turn, isPrompt(item, turn) ? turn.id : item.id, answer)
  }

  private prompt(content: UserInput[], turn: Turn, id: string, answer?: QuestionAnswer): void {
    const at = turn.startedAt !== null ? { at: turn.startedAt * 1000 } : {}
    const images = promptImages(content)
    for (const row of promptItems(textOf(content), images, { id, at, anchor: id === turn.id ? id : undefined, answer })) this.push(row)
  }

  private spawnRows(item: SpawnItem, turn: Turn): void {
    for (const child of spawnedBy(item)) {
      if (this.spawns.shown.has(child)) continue
      this.spawns.shown.add(child)
      const outcome = this.spawns.outcomes.get(child) ?? this.ctx.childOutcomes?.get(child) ?? spawnFallback(child, turn)
      this.push(actionItem(subAgentCard(child, spawnTitle(item)), outcome))
    }
  }

  private actions(item: ThreadItem, turn: Turn): void {
    const cards = new Map(cardsFor(item, this.ctx.cwd).map((card) => [card.id, card]))
    for (const completion of completionsFor(item, this.ctx.cwd)) {
      const card = cards.get(completion.actionId)
      if (card) this.push(actionItem(card, startStamped(card, settled(completion, turn), turn)))
    }
  }

  private divider(id: string, turn: Turn): void {
    const anchor = isCompactTurn(turn) ? { checkpointUuid: turn.id } : {}
    this.push({ kind: 'assistant', id, text: '', compact: { initiator: compactInitiator(turn), ...anchor } })
  }

  private partials(turn: Turn): Array<[string, string]> {
    const prefix = partialKey(turn.id, '')
    const present = new Set(turn.items.flatMap((i) => (i.type === 'agentMessage' && i.text ? [i.id] : [])))
    return Object.entries(this.ctx.partials).flatMap(([key, text]): Array<[string, string]> => {
      const id = key.slice(prefix.length)
      return key.startsWith(prefix) && text && !present.has(id) ? [[id, text]] : []
    })
  }

  private answered(asked: SettledEntry[], afterItemId?: string): SettledEntry[] {
    const due = (e: SettledEntry): boolean => afterItemId === undefined || e.afterItemId === afterItemId
    for (const e of asked) if (due(e)) this.push(settledItem(e))
    return asked.filter((e) => !due(e))
  }

  private assistant(id: string, text: string): void {
    if (text) this.push({ kind: 'assistant', id, text })
  }

  private thinking(id: string, text: string): void {
    if (text) this.push({ kind: 'thinking', id, text })
  }

  private push(item: HistoryItem): void {
    this.out.push(item)
  }
}

function settled(c: ItemCompletion, turn: Turn): ItemCompletion {
  if (c.status !== 'running' || turn.status === 'inProgress') return c
  return { ...c, status: 'error', resultLabel: 'interrupted' }
}

function startStamped(card: ActionCard, c: ItemCompletion, turn: Turn): ItemCompletion {
  const at = turn.completedAt ?? turn.startedAt
  return c.status === 'done' && at !== null && isSessionStart(card.tool) ? { ...c, sent: { at: at * 1000 } } : c
}

function spawnFallback(actionId: string, turn: Turn): ItemCompletion {
  if (turn.status === 'inProgress') return { actionId, status: 'running', output: '' }
  if (turn.status === 'interrupted') return { actionId, status: 'error', resultLabel: 'interrupted', output: '' }
  return { actionId, status: 'done', output: '' }
}

function promptFirst(items: ThreadItem[]): ThreadItem[] {
  const at = items.findIndex((i) => i.type === 'userMessage')
  return at <= 0 ? items : [items[at]!, ...items.slice(0, at), ...items.slice(at + 1)]
}

function actionItem(card: ActionCard, c: ItemCompletion): HistoryItem {
  return {
    kind: 'action',
    id: card.id,
    card: { ...card, status: c.status, ...(c.resultLabel !== undefined ? { resultLabel: c.resultLabel } : {}), ...(c.images ? { images: c.images } : {}) },
    output: c.output,
    ...(c.diff ? { diff: c.diff } : {}),
    ...(c.sent ? { sent: c.sent } : {})
  }
}

const isCompactTurn = (turn: Turn): boolean => turn.items.every((i) => i.type === 'contextCompaction')
const compactInitiator = (turn: Turn): 'manual' | 'auto-window' => (isCompactTurn(turn) ? 'manual' : 'auto-window')

const isPrompt = (item: ThreadItem, turn: Turn): boolean => turn.items.find((i) => i.type === 'userMessage') === item
