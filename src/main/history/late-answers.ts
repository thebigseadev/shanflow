// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentQuestion, HistoryItem } from '@shared/protocol'
import type { AnsweredQuestionEntry } from '../ports'
import { answeredQuestionItem, lateAnswerText, readLateAnswer, type ClassifiedUserFrame } from '../transcript'

export class LateAnswers {
  private readonly saved: Set<string>
  private readonly open: { id: string; index: number; questions: AgentQuestion[] }[] = []

  public constructor(
    answered: ReadonlyMap<string, AnsweredQuestionEntry>,
    private readonly items: HistoryItem[]
  ) {
    const late = [...answered.values()].filter((e) => e.late && e.answers)
    this.saved = new Set(late.map((e) => lateAnswerText(e.questions, e.answers!).trim()))
  }

  public onQuestion(id: string, index: number, questions: AgentQuestion[]): void {
    this.open.push({ id, index, questions })
  }

  public settle(frame: ClassifiedUserFrame, at: number | undefined): ClassifiedUserFrame {
    const unread = (frame.lateAnswers ?? []).filter((text) => !this.saved.has(text) && !this.settleOpen(text, at))
    if (!unread.length) return frame
    return { ...frame, kind: 'prompt', text: [...unread, frame.text].filter(Boolean).join('\n') }
  }

  private settleOpen(text: string, at: number | undefined): boolean {
    for (let i = this.open.length - 1; i >= 0; i--) {
      const { id, index, questions } = this.open[i]!
      const answers = readLateAnswer(text, questions)
      if (!answers) continue
      this.items[index] = answeredQuestionItem({ toolUseId: id, questions, answers, at: at ?? 0 })
      this.open.splice(i, 1)
      return true
    }
    return false
  }
}
