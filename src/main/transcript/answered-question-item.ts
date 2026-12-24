// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem } from '@shared/protocol'
import type { AnsweredQuestionEntry, SettledEntry } from '../ports'

export const settledItem = (e: SettledEntry): HistoryItem => ('questions' in e ? answeredQuestionItem(e) : e.card)

export const answeredQuestionItem = (e: AnsweredQuestionEntry): HistoryItem => ({
  kind: 'question',
  id: e.toolUseId,
  questions: e.questions,
  answers: e.answers,
  at: e.at
})
