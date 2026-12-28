// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { withCodes } from '@shared/card-values'
import type { AgentQuestion } from '@shared/protocol'
import { useStore } from '../../../store'
import { isEditableTarget } from '../../lib/keyboard'
import { ENTER, ownKeyTip } from '../../lib/keyHint'
import { QuestionOther } from './QuestionOther'
import { QuestionRecords, plural, shownAnswers, type QuestionItem } from './QuestionRecords'
import { DcHead, DecisionCard } from './DecisionCard'
import { ChevronDown, ChevronUp } from '../../icons'
import { cardChoice, cardKeys, useFocusOnAct } from './card-keys'
import { Codes, HiddenNote } from './HiddenCodes'
import { useThreadSession } from '../thread-engine'
import { getT, useT } from '../../../i18n'
import { answersOf, initialDrafts, nextUnanswered, setText, toggle, toggleOther, type Draft } from './question-draft'
import { TEST_IDS } from '../../../testids'
import { Button } from '../../controls'

const tagOf = (q: AgentQuestion, qi: number): string => q.header || getT()('thread.question.tag', { n: String(qi + 1) })

export function QuestionPrompt({ item }: { item: QuestionItem }) {
  const t = useT()
  const sid = useThreadSession()
  const answer = useStore((s) => s.answerQuestion)
  const [drafts, setDrafts] = useState(() => initialDrafts(item.questions, !!item.async))
  const [active, setActive] = useState(0)
  const [shut, setShut] = useState(false)
  if (item.status !== 'pending') return <QuestionRecords item={item} />

  const { questions } = item
  const n = questions.length
  const answers = questions.map((q, qi) => answersOf(q, drafts[qi]!))
  const count = answers.filter((a) => a.length > 0).length

  const pick = (qi: number, label: string): void => {
    const multi = questions[qi]!.multiSelect
    const next = toggle(drafts, qi, label, multi)
    setDrafts(next)
    if (multi) return
    const to = nextUnanswered(questions, next, qi)
    setActive(to < 0 ? qi : to)
  }

  const step = (e: KeyboardEvent<HTMLElement>): boolean => {
    const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!dir || isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
    e.preventDefault()
    setActive(Math.min(n - 1, Math.max(0, active + dir)))
    return true
  }

  const row = (q: AgentQuestion, qi: number) => {
    const tag = tagOf(q, qi)
    if (qi === active)
      return (
        <ActiveQuestion
          key={qi}
          q={q}
          tag={tag}
          draft={drafts[qi]!}
          onPick={(label) => pick(qi, label)}
          onOther={() => setDrafts((d) => toggleOther(d, qi, q.multiSelect))}
          onText={(text) => setDrafts((d) => setText(d, qi, text))}
        />
      )
    const done = shownAnswers(q, answers[qi]!)
    if (done) return <DoneRow key={qi} q={q} tag={tag} answer={done} onOpen={() => setActive(qi)} />
    return <TodoRow key={qi} q={q} tag={tag} onOpen={() => setActive(qi)} />
  }

  const multi = !!questions[active]?.multiSelect
  const progress = <span className="aside prog">{t('thread.pick.shownOf', { shown: count, total: n })}</span>
  const head = item.async ? (
    <>
      {shut && (
        <span className="dc-ask">
          <Codes text={questions[active]!.question} />
        </span>
      )}
      {progress}
      <SeatToggle shut={shut} onToggle={() => setShut(!shut)} />
    </>
  ) : (
    progress
  )
  return (
    <DecisionCard
      className={`q-card${shut ? ' shut' : ''}`}
      data-testid={TEST_IDS.questionCard}
      aria-label={t('thread.question.cardLabel', { count: n })}
      {...cardKeys(step)}
    >
      <DcHead kind="question" after={head}>
        {plural(n)}
      </DcHead>
      {!shut && questions.map(row)}
      {!shut && <HiddenNote of={questions} />}
      {!shut && (
        <div className="dc-acts">
          <Button
            variant="primary"
            className="q-commit"
            {...cardChoice(undefined, 'submit')}
            onClick={() => answer(sid, item.requestId, answers)}
            disabled={count < n}
            data-tip={t('thread.question.sendAnswers')}
            {...ownKeyTip(ENTER)}
          >
            {t('common.send')}
          </Button>
          <Button className="q-dismiss" {...cardChoice(undefined)} onClick={() => answer(sid, item.requestId, null)}>
            {t('thread.elicit.dismiss')}
          </Button>
        </div>
      )}
    </DecisionCard>
  )
}

export function SeatToggle({ shut, onToggle }: { shut: boolean; onToggle: () => void }) {
  const t = useT()
  const label = t(shut ? 'thread.question.show' : 'thread.question.hide')
  return (
    <button
      type="button"
      className="dc-tog"
      aria-label={label}
      data-tip={label}
      aria-expanded={!shut}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      {shut ? <ChevronUp /> : <ChevronDown />}
    </button>
  )
}

function ActiveQuestion({
  q,
  tag,
  draft,
  onPick,
  onOther,
  onText
}: {
  q: AgentQuestion
  tag: string
  draft: Draft
  onPick: (label: string) => void
  onOther: () => void
  onText: (text: string) => void
}) {
  const id = useId()
  return (
    <>
      <div className="dc-qblock">
        <span className="dc-tag">{tag}</span>
        <div className="dc-q q-title" id={id}>
          <Codes text={q.question} />
        </div>
      </div>
      <div className="dc-opts" role="group" aria-labelledby={id}>
        {q.options.map((o, oi) => (
          <Option
            key={o.label}
            n={oi + 1}
            label={o.label}
            description={o.description}
            sel={draft.picks.includes(o.label)}
            onPick={() => onPick(o.label)}
          />
        ))}
        <QuestionOther q={q} on={draft.other} text={draft.text} onToggle={onOther} onText={onText} />
      </div>
    </>
  )
}

function Option({
  n,
  label,
  description,
  sel,
  onPick
}: {
  n: number
  label: string
  description: string | undefined
  sel: boolean
  onPick: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useFocusOnAct(ref, n === 1)
  return (
    <button
      ref={ref}
      type="button"
      className={`dc-opt${sel ? ' sel' : ''}`}
      aria-pressed={sel}
      aria-keyshortcuts={String(n)}
      onClick={onPick}
    >
      <span className="n">{n}</span>
      <span>
        <Codes text={label} />
        {description && (
          <span className="d">
            <Codes text={description} />
          </span>
        )}
      </span>
    </button>
  )
}

function DoneRow({ q, tag, answer, onOpen }: { q: AgentQuestion; tag: string; answer: string; onOpen: () => void }) {
  const t = useT()
  return (
    <button type="button" className="dc-done" onClick={onOpen} data-tip={t('thread.question.reopen')}>
      <span className="dc-tag">{tag}</span>
      <span className="qq">
        <Codes text={q.question} />
      </span>
      <b className="q-ans">
        <Codes text={answer} />
      </b>
      <span className="edit">{t('thread.question.change')}</span>
    </button>
  )
}

function TodoRow({ q, tag, onOpen }: { q: AgentQuestion; tag: string; onOpen: () => void }) {
  return (
    <button type="button" className="dc-todo" onClick={onOpen} data-tip={withCodes(q.question)}>
      <span className="dc-tag">{tag}</span>
      <span className="qq">
        <Codes text={q.question} />
      </span>
    </button>
  )
}
