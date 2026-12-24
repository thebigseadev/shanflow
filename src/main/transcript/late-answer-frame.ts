// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentQuestion } from '@shared/protocol'

export const LATE_ANSWER_LEAD = 'The user answered the question you asked earlier:\n- '
const NO_ANSWER = '(no selection)'
const LATE_ANSWER_RE = new RegExp(`^${LATE_ANSWER_LEAD}.+: `, 's')

type AnswerLabel = (q: AgentQuestion) => string

const lineHead = (q: AgentQuestion, i: number, label: AnswerLabel): string => `${label(q) || `Question ${i + 1}`}: `
const lateLabel: AnswerLabel = (q) => q.question || q.header

export function answerLines(questions: AgentQuestion[], answers: string[][], label: AnswerLabel): string {
  return questions.map((q, i) => `- ${lineHead(q, i, label)}${answers[i]?.length ? answers[i].join(', ') : NO_ANSWER}`).join('\n')
}

export const lateAnswerText = (questions: AgentQuestion[], answers: string[][]): string =>
  `The user answered the question you asked earlier:\n${answerLines(questions, answers, lateLabel)}`

export const isLateAnswer = (text: string): boolean => LATE_ANSWER_RE.test(text)

export function readLateAnswer(text: string, questions: AgentQuestion[]): string[][] | undefined {
  const answers: string[][] = []
  let rest = text.slice(LATE_ANSWER_LEAD.length - '\n- '.length)
  for (const [i, q] of questions.entries()) {
    const head = `\n- ${lineHead(q, i, lateLabel)}`
    if (!rest.startsWith(head)) return undefined
    const next = questions[i + 1]
    const end = next ? rest.indexOf(`\n- ${lineHead(next, i + 1, lateLabel)}`, head.length) : rest.length
    if (end < 0) return undefined
    const answer = rest.slice(head.length, end)
    answers.push(answer === NO_ANSWER ? [] : [answer])
    rest = rest.slice(end)
  }
  return questions.length ? answers : undefined
}
