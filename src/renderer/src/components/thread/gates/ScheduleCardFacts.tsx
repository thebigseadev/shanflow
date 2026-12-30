// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, type ReactNode } from 'react'
import type { AgentEngine, PermissionMode, ScheduleFacts, ScheduleProposal, SupportedModel } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { presetOf } from '@shared/schedule-time'
import { modeWord } from '@shared/session-words'
import { useStore } from '../../../store'
import { ENGINE_MARK } from '../../icons'
import { modelShortLabel } from '../../lib/model-label'
import { FactDot, Facts } from '../../lib/FactDot'
import { modePicks } from '../../composer/mode-options'
import { clockRun } from '../schedule-words'
import { dateWords, weekdayClock } from '../../schedules/when-words'
import { whenPhrase } from '../../schedules/when-phrase'
import { useThreadEngine } from '../thread-engine'
import { Pick } from './CardControls'
import { useT, type T } from '../../../i18n'
import type { MessageKey } from '@shared/i18n'
import { richT } from '../../../i18n/rich'

const PICKABLE: readonly PermissionMode[] = ['default', 'acceptEdits', 'plan']
const rank = (m: PermissionMode): number => (PICKABLE.includes(m) ? PICKABLE.indexOf(m) : PICKABLE.length)

interface Words {
  when: string
  project: string
  model: string
  mode: string
}

function wordsOf(t: T, f: ScheduleFacts, models: SupportedModel[]): Words {
  return {
    when: whenPhrase(f.when),
    project: f.projectName,
    model: f.model ? modelShortLabel(f.model, models) : ENGINE_NAME[f.engine],
    mode: modeWord(t, f.permissionMode, f.engine)
  }
}

function withDots(parts: ReactNode[]): ReactNode[] {
  return parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <span className="dt">
          <FactDot />
        </span>
      )}
      {p}
    </Fragment>
  ))
}

function Changed({ was, now, children }: { was: string | undefined; now: string; children?: ReactNode }) {
  return (
    <>
      {was !== undefined && was !== now && <span className="was">{was}</span>}
      {children ?? <span>{now}</span>}
    </>
  )
}

function ModelFact({ engine, label }: { engine: AgentEngine; label: string }) {
  const Mark = ENGINE_MARK[engine]
  return (
    <span className="ic">
      <Mark className="em" />
      {label}
    </span>
  )
}

export const modePicked = (p: ScheduleProposal): boolean =>
  (p.action === 'create' || p.action === 'update') && p.draft.target.kind === 'new-session'

function ModePick({
  after,
  value,
  onPick
}: {
  after: ScheduleFacts
  value: PermissionMode
  onPick: (m: PermissionMode) => void
}) {
  const t = useT()
  const { engine } = after
  const options = modePicks(engine)
    .filter((m) => m.value !== 'bypass' && (engine !== 'claude' || PICKABLE.includes(m.value) || m.value === after.permissionMode))
    .sort((a, b) => rank(a.value) - rank(b.value))
  return (
    <Pick
      label={t('thread.schedule.mode')}
      value={value}
      options={options}
      title={t('thread.schedule.mode')}
      onPick={(v) => onPick(v as PermissionMode)}
    />
  )
}

const noBypass = (t: T, show: boolean | undefined, agent: string, tip: MessageKey): ReactNode =>
  show && (
    <span className="why" data-tip={t(tip)}>
      {t('thread.schedule.noBypass', { agent })}
    </span>
  )

function repeatEnd(t: T, f: ScheduleFacts): ReactNode[] {
  const end = f.endsAt
  if (end === undefined) return []
  const runs = f.frequency.next.filter((t) => t <= end)
  const [only] = runs
  const once = runs.length === 1 && only !== undefined && f.when.kind !== 'once'
  return [<span>{once ? t('thread.schedule.runsOnce', { when: weekdayClock(only) }) : t('thread.schedule.ends', { date: dateWords(end) })}</span>]
}

interface FactsProps {
  proposal: ScheduleProposal
  mode: PermissionMode
  onMode: (m: PermissionMode) => void
}

function factParts(t: T, { proposal, mode, onMode }: FactsProps, models: SupportedModel[], agent: string): ReactNode[] {
  const { after, before } = proposal
  const a = wordsOf(t, after, models)
  switch (proposal.action) {
    case 'create':
      return [
        <b>{a.when}</b>,
        <span>{a.project}</span>,
        <ModelFact engine={after.engine} label={a.model} />,
        <>
          <ModePick after={after} value={mode} onPick={onMode} />
          {noBypass(t, proposal.bypassDropped, agent, 'thread.schedule.createBypassTip')}
        </>
      ]
    case 'update': {
      const b = before ? wordsOf(t, before, models) : undefined
      const picked = modePicked(proposal)
      return [
        <Changed was={b?.when} now={a.when}>
          <b>{a.when}</b>
        </Changed>,
        <Changed was={b?.project} now={a.project} />,
        <Changed was={b?.model} now={a.model}>
          <ModelFact engine={after.engine} label={a.model} />
        </Changed>,
        <>
          <Changed was={b?.mode} now={picked ? modeWord(t, mode, after.engine) : a.mode}>
            {picked ? <ModePick after={after} value={mode} onPick={onMode} /> : undefined}
          </Changed>
          {noBypass(t, proposal.bypassDropped, agent, 'thread.schedule.changeBypassTip')}
        </>
      ]
    }
    case 'delete':
      return [
        <b>{a.when}</b>,
        <span>{a.project}</span>,
        <span>{a.mode}</span>,
        ...(proposal.paused ? [<span>{t('thread.schedule.paused')}</span>] : [])
      ]
    case 'repeat':
      return [<b>{a.when}</b>, ...repeatEnd(t, after), <span>{a.mode}</span>]
  }
}

export function ScheduleCardFacts(props: FactsProps) {
  const t = useT()
  const models = useStore((s) => s.supportedModels)
  const agent = ENGINE_NAME[useThreadEngine()]
  return (
    <div className="dc-facts" aria-label={t('thread.schedule.whatRuns')}>
      {withDots(factParts(t, props, models, agent))}
    </div>
  )
}

export function NextTimes({ proposal }: { proposal: ScheduleProposal }) {
  const t = useT()
  const { after, before } = proposal
  const changed = proposal.action === 'update' && before && before.frequency.summary !== after.frequency.summary
  const custom = after.when.kind === 'cron' && !presetOf(after.when.expr)
  if (!changed || !custom || !after.frequency.next.length) return null
  return (
    <div className="dc-facts next">
      <span>
        {richT(t, 'thread.schedule.next', { times: <Facts text={clockRun(after.frequency.next)} /> })}
      </span>
    </div>
  )
}
