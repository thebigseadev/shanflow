// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, AgentQuestion, HistoryItem, QuestionAnswer } from '@shared/protocol'
import { replyText } from '@shared/question-mask'
import type { AnsweredQuestionEntry, SettledEntry } from '../ports'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'

export type AgentMessage = Extract<ThreadItem, { type: 'agentMessage' }>

export function isAsyncQuestion(item: AgentMessage): boolean {
  return !!item.questions?.length
}

export function asyncQuestionEvent(sessionId: string, item: AgentMessage): AgentEvent {
  return { type: 'question.asked', sessionId, requestId: item.id, toolUseId: item.id, questions: questionsOf(item), async: true }
}

type QuestionHistoryItem = Extract<HistoryItem, { kind: 'question' }>

export class RepliedQuestions {
  private open: QuestionHistoryItem[] = []

  public constructor(private readonly settled: ReadonlyMap<string, AnsweredQuestionEntry> = new Map()) {}

  public asked(item: AgentMessage): HistoryItem {
    const row: QuestionHistoryItem = { kind: 'question', id: item.id, questions: questionsOf(item) }
    if (this.settled.get(item.id)?.answers === null) row.replied = true
    else this.open.push(row)
    return row
  }

  public replied(text: string): QuestionAnswer | undefined {
    const sent = this.open
      .map((row) => this.settled.get(row.id))
      .find((e) => !!e?.answers && replyText(e.questions, e.answers) === text)
    for (const row of this.open) row.replied = true
    this.open = []
    return sent?.answers ? { questions: sent.questions, answers: sent.answers } : undefined
  }
}

export function asyncSettled(entries: SettledEntry[]): Map<string, AnsweredQuestionEntry> {
  return new Map(entries.flatMap((e) => ('questions' in e && e.turnId === undefined ? [[e.toolUseId, e] as const] : [])))
}

function questionsOf(item: AgentMessage): AgentQuestion[] {
  return (item.questions ?? []).map((q) => ({
    header: '',
    question: q.title,
    options: (q.options ?? []).map((label) => ({ label })),
    multiSelect: false
  }))
}
