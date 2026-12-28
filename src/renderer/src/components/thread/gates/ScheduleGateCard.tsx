// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { PermissionMode, ScheduleAction, ScheduleAnswer, ScheduleProposal } from '@shared/protocol'
import { useStore, type ThreadItem } from '../../../store'
import { trace } from '../../lib/trace'
import { keyTip } from './approval-copy'
import { cardChoice, cardKeys } from './card-keys'
import { DcHead, DecisionCard } from './DecisionCard'
import { NextTimes, ScheduleCardFacts, modePicked } from './ScheduleCardFacts'
import { UnattendedLine } from './UnattendedLine'
import { Codes, HiddenNote } from './HiddenCodes'
import { useThreadSession } from '../thread-engine'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../../i18n'
import { Button } from '../../controls'

const log = trace('thread')

type ScheduleGateItem = Extract<ThreadItem, { role: 'scheduleGate' }>

interface CardCopy {
  label: MessageKey
  title: MessageKey
  go: MessageKey
  safe: MessageKey
}

const COPY: Record<ScheduleAction, CardCopy> = {
  create: {
    label: 'thread.scheduleCard.create.label',
    title: 'thread.scheduleCard.create.title',
    go: 'thread.scheduleCard.create.go',
    safe: 'thread.scheduleCard.notScheduled'
  },
  update: {
    label: 'thread.scheduleCard.update.label',
    title: 'thread.scheduleCard.update.title',
    go: 'thread.scheduleCard.update.go',
    safe: 'thread.scheduleCard.notChanged'
  },
  delete: {
    label: 'thread.scheduleCard.delete.label',
    title: 'thread.scheduleCard.delete.title',
    go: 'common.delete',
    safe: 'thread.scheduleCard.kept'
  },
  repeat: {
    label: 'thread.scheduleCard.repeat.label',
    title: 'thread.scheduleCard.repeat.title',
    go: 'thread.scheduleCard.repeat.go',
    safe: 'thread.scheduleCard.notRepeated'
  }
}

export function ScheduleGateCard({ item }: { item: ScheduleGateItem }) {
  const t = useT()
  const { proposal, requestId } = item
  const { action } = proposal
  const sessionId = useThreadSession()
  const answerStore = useStore((s) => s.answerScheduleProposal)
  const [mode, setMode] = useState<PermissionMode>(proposal.after.permissionMode)
  const pending = item.status === 'pending'
  const copy = COPY[action]
  const answer = (a: ScheduleAnswer): void => {
    if (!pending) return
    log('schedule-answer', { requestId, action, answer: a.answer })
    void answerStore(sessionId, requestId, a)
  }
  const approve = (): void =>
    answer(modePicked(proposal) ? { answer: 'approve', permissionMode: mode } : { answer: 'approve' })
  const reject = (): void => answer({ answer: 'reject' })
  const edit = (): void => answer({ answer: 'edit' })
  return (
    <DecisionCard className="sched-card" aria-label={t(copy.label)} {...(pending ? cardKeys() : {})}>
      <PromptHead proposal={proposal} title={t(copy.title, { name: (action === 'update' ? (proposal.before ?? proposal.after) : proposal.after).name })} />
      <ScheduleCardFacts proposal={proposal} mode={mode} onMode={setMode} />
      <NextTimes proposal={proposal} />
      <UnattendedLine requestId={requestId} safe={t(copy.safe)} />
      {action === 'delete' ? (
        <div className="dc-acts">
          <Button
            variant="default"
            disabled={!pending}
            {...keyTip(1, t('thread.scheduleCard.keepIt'))}
            {...cardChoice(1, 'safe')}
            onClick={reject}
          >
            {t('thread.scheduleCard.keepIt')}
          </Button>
          <Button
            variant="danger"
            disabled={!pending}
            {...keyTip(2, t('thread.scheduleCard.runsKept'))}
            {...cardChoice(2, 'lasting')}
            onClick={approve}
          >
            {t('common.delete')}
          </Button>
        </div>
      ) : (
        <div className="dc-acts">
          <Button variant="primary" disabled={!pending} {...keyTip(1, t(copy.go))} {...cardChoice(1)} onClick={approve}>
            {t(copy.go)}
          </Button>
          <Button
            disabled={!pending}
            {...keyTip(2, t('thread.scheduleCard.editFirstTip'))}
            {...cardChoice(2)}
            onClick={edit}
          >
            {t('thread.scheduleCard.editFirst')}
          </Button>
          <Button disabled={!pending} {...keyTip(3, t('common.cancel'))} {...cardChoice(3, 'safe')} onClick={reject}>
            {t('common.cancel')}
          </Button>
        </div>
      )}
    </DecisionCard>
  )
}

function PromptHead({ proposal, title }: { proposal: ScheduleProposal; title: string }) {
  const t = useT()
  const [showOld, setShowOld] = useState(false)
  const old = proposal.action === 'update' ? proposal.before?.prompt : undefined
  const changed = old !== undefined && old !== proposal.after.prompt
  const toggle = changed && (
    <button
      type="button"
      className="sc-chg"
      aria-pressed={showOld}
      data-tip={t(showOld ? 'thread.scheduleCard.showNew' : 'thread.scheduleCard.showOld')}
      onClick={() => setShowOld(!showOld)}
    >
      {t(showOld ? 'thread.scheduleCard.was' : 'thread.scheduleCard.changed')}
    </button>
  )
  return (
    <>
      <DcHead kind="clock" after={toggle}>
        {title}
      </DcHead>
      <div className={changed && showOld ? 'dc-quote whole old' : 'dc-quote whole'}>
        <Codes text={changed && showOld ? old : proposal.after.prompt} />
      </div>
      <HiddenNote of={[title, old, proposal.after.prompt]} />
    </>
  )
}
