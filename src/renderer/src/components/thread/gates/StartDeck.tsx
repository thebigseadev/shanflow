// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { StartAnswer, StartChoice, StartProposal, StartRecord, StartSetup } from '@shared/protocol'
import { useStore } from '../../../store'
import { DcHead, DecisionCard } from './DecisionCard'
import { StartBody } from './StartBody'
import { useModelName } from './StartFacts'
import { StartRecordLine } from './StartRecords'
import { reviewTitle, useStartAnswers, type StartGateItem } from './StartShared'
import { keyTip } from './approval-copy'
import { cardChoice, cardKeys } from './card-keys'
import { initialSetup } from './start-setup'
import { UnattendedLine } from './UnattendedLine'
import { ChevronRight, ENGINE_MARK, IsoMark } from '../../icons'
import type { MessageKey } from '@shared/i18n'
import { Codes } from './HiddenCodes'
import { getT, useT } from '../../../i18n'
import { Button } from '../../controls'

const ANSWERED: Record<StartRecord['verb'], MessageKey> = {
  started: 'thread.start.started',
  here: 'thread.start.doingHere',
  'not-started': 'thread.start.skipped'
}

export function StartDeck({ item }: { item: StartGateItem }) {
  const t = useT()
  const models = useStore((s) => s.supportedModels)
  const [setups, setSetups] = useState<Record<number, StartSetup>>(() =>
    Object.fromEntries(item.tasks.map((p) => [p.index, initialSetup(p, models)]))
  )
  const [open, setOpen] = useState<number>()
  const { busy, send } = useStartAnswers(item)
  if (item.status !== 'pending')
    return item.tasks.map((p) => (
      <StartRecordLine
        key={p.index}
        record={item.decided[p.index] ?? { index: p.index, title: p.title, verb: 'not-started' }}
        at={item.decidedAt[p.index]}
      />
    ))
  const left = item.tasks.filter((p) => !item.decided[p.index])
  const answer = (tasks: StartProposal[], choice: StartChoice): void => {
    setOpen(undefined)
    send(tasks.map(({ index }): StartAnswer => (choice === 'start' ? { index, choice, setup: setups[index] } : { index, choice })))
  }
  const keys = cardKeys()
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key === 'Escape' && open !== undefined) {
      e.preventDefault()
      e.currentTarget.querySelector<HTMLElement>('.dc-ln.open > .dc-ln-h')?.focus()
      setOpen(undefined)
    }
    keys.onKeyDown?.(e)
  }
  return (
    <DecisionCard className="start" aria-label={t('thread.start.deckLabel')} {...keys} onKeyDown={onKeyDown}>
      <DcHead kind="nest">{t('thread.start.deckTitle', { count: item.tasks.length })}</DcHead>
      <div className="dc-items">
        {item.tasks.map((p) => {
          const setup = setups[p.index] ?? p.plan
          const decided = item.decided[p.index]
          if (decided) return <DoneLine key={p.index} proposal={p} setup={setup} verb={decided.verb} />
          return (
            <DeckLine key={p.index} proposal={p} setup={setup} open={open === p.index} onToggle={() => setOpen(open === p.index ? undefined : p.index)}>
              <StartBody
                proposal={p}
                setup={setup}
                onSetup={(next) => setSetups({ ...setups, [p.index]: next })}
                busy={busy}
                decline={t('thread.start.skip')}
                onAnswer={(choice) => answer([p], choice)}
              />
            </DeckLine>
          )
        })}
      </div>
      <UnattendedLine requestId={item.requestId} safe={t('thread.start.notStarted')} />
      <DeckActs left={left.length} total={item.tasks.length} busy={busy} main={open === undefined} onAnswer={(choice) => answer(left, choice)} />
    </DecisionCard>
  )
}

interface DeckActsProps {
  left: number
  total: number
  busy: boolean
  main: boolean
  onAnswer: (choice: StartChoice) => void
}

function DeckActs({ left, total, busy, main, onAnswer }: DeckActsProps) {
  const t = useT()
  const eachOwn = t('thread.start.eachOwn')
  const cancel = t(left === 1 ? 'common.cancel' : 'thread.start.cancelAll')
  return (
    <div className="dc-acts">
      <Button
        variant={main ? 'primary' : undefined}
        disabled={busy}
        {...(main ? { ...keyTip(1, eachOwn), ...cardChoice(1) } : { 'data-tip': eachOwn, ...cardChoice(undefined) })}
        onClick={() => onAnswer('start')}
      >
        {startAllLabel(left, total)}
      </Button>
      <Button
        disabled={busy}
        {...(main ? { ...keyTip(2, cancel), ...cardChoice(2, 'safe') } : { 'data-tip': cancel, ...cardChoice(undefined) })}
        onClick={() => onAnswer('decline')}
      >
        {cancel}
      </Button>
    </div>
  )
}

function startAllLabel(left: number, total: number): string {
  const t = getT()
  if (left === total) return t('thread.start.all', { total: String(total) })
  return left === 1 ? t('thread.start.lastOne') : t('thread.start.others', { left: String(left) })
}

interface DeckLineProps {
  proposal: StartProposal
  setup: StartSetup
  open: boolean
  onToggle: () => void
  children: ReactNode
}

function DeckLine({ proposal, setup, open, onToggle, children }: DeckLineProps) {
  const t = useT()
  const id = useId()
  const model = useModelName(setup)
  const Mark = ENGINE_MARK[setup.engine]
  return (
    <div className={open ? 'dc-ln open' : 'dc-ln'}>
      <button type="button" className="dc-ln-h" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <Mark className="em" />
        <span className="t">
          <span className="n">
            <Codes text={proposal.title} />
          </span>
          {!open && (
            <span className="sub">
              {model}
              {setup.folder === 'worktree' && (
                <span className="wt" data-tip={`${t('thread.start.newWorktreeChoice')} ${proposal.worktreeName ?? ''}`.trim()}>
                  <IsoMark />
                </span>
              )}
            </span>
          )}
        </span>
        <span className="end">
          {open && (
            <span className="kind" data-tip={reviewTitle(proposal)}>
              {t('thread.start.kind', { kind: proposal.kind })}
            </span>
          )}
          <ChevronRight />
        </span>
      </button>
      {open && (
        <div className="dc-ln-b" id={id}>
          {children}
        </div>
      )}
    </div>
  )
}

function DoneLine({ proposal, setup, verb }: { proposal: StartProposal; setup: StartSetup; verb: StartRecord['verb'] }) {
  const t = useT()
  const Mark = ENGINE_MARK[setup.engine]
  return (
    <div className="dc-ln-done">
      <Mark className="em" />
      <span className="t">{proposal.title}</span>
      <span className="end">{t(ANSWERED[verb])}</span>
    </div>
  )
}
