// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ElicitationAnswer, ElicitationField, ElicitationValue } from '@shared/protocol'
import { fieldProblem, formContent, isBlank } from '@shared/mcp-elicitation-form'
import { absoluteTime, useStore, type ThreadItem } from '../../../store'
import { formatClock } from '@shared/schedule-time'
import { Field, problemText } from './ElicitationFields'
import { UnattendedLine } from './UnattendedLine'
import { DcHead, DcIcon, DecisionCard } from './DecisionCard'
import { keyTip } from './approval-copy'
import { FactDot } from '../../lib/FactDot'
import { cardChoice, cardKeys } from './card-keys'
import { Codes, HiddenNote } from './HiddenCodes'
import { getT, useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { Button } from '../../controls'

type ElicitationItem = Extract<ThreadItem, { role: 'elicitation' }>
type Values = Record<string, ElicitationValue | undefined>

const initial = (fields: ElicitationField[]): Values => Object.fromEntries(fields.map((f) => [f.key, f.default]))

const headline = (server: string, page: boolean): string =>
  getT()(page ? 'thread.elicit.headline.page' : 'thread.elicit.headline.form', { server })

function PageAddress({ url }: { url: string }) {
  const u = new URL(url)
  return (
    <div className="dc-well el-url">
      {u.origin}
      <span className="p">{u.pathname}</span>
    </div>
  )
}

const hostPath = (url: string): string => {
  const u = new URL(url)
  return u.host + u.pathname
}

function recordLine(item: ElicitationItem): ReactNode {
  const t = getT()
  const { server, url } = item.elicitation
  const who = { who: <b>{server}</b> }
  const asked = (): ReactNode => richT(t, url ? 'thread.elicit.askedPage' : 'thread.elicit.askedDetails', who)
  const n = item.answers
  switch (item.status) {
    case 'accept':
      if (url)
        return (
          <>
            {t('thread.elicit.opened')}
            <FactDot />
            <b>{hostPath(url)}</b>
          </>
        )
      return (
        <>
          {richT(t, 'thread.elicit.sentTo', who)}
          {!!n && (
            <>
              <FactDot />
              {t('thread.elicit.answers', { count: n })}
            </>
          )}
        </>
      )
    case 'decline':
      return (
        <>
          {t('thread.elicit.declined')}
          <FactDot />
          {asked()}
        </>
      )
    case 'cancel':
      return (
        <>
          {t('thread.elicit.dismissed')}
          <FactDot />
          {asked()}
        </>
      )
    default:
      return item.cancelReason === 'resolved' ? (
        <>{richT(t, 'thread.elicit.withdrawn', who)}</>
      ) : (
        <>
          {t('thread.elicit.cancelled')}
          <FactDot />
          {richT(t, 'thread.elicit.turnStopped', who)}
        </>
      )
  }
}

function ElicitationRecord({ item }: { item: ElicitationItem }) {
  const at = item.settledAt
  return (
    <div className="perm-note elicit-rec" role="status">
      <DcIcon kind="plug" />
      <span className="pn-t">
        {recordLine(item)}
        {at !== undefined && (
          <span data-tip={absoluteTime(at)}>
            <FactDot />
            {formatClock(at)}
          </span>
        )}
      </span>
    </div>
  )
}

export function Elicitation({ item }: { item: ElicitationItem }) {
  const t = useT()
  const answer = useStore((s) => s.answerElicitation)
  const { elicitation: e } = item
  const fields = e.fields ?? []
  const page = !!e.url
  const [values, setValues] = useState<Values>(() => initial(fields))
  const [tries, setTries] = useState(0)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (tries) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [tries])
  if (item.status !== 'pending') return <ElicitationRecord item={item} />

  const missing = fields.some((f) => f.required && isBlank(values[f.key]))
  const reply = (a: ElicitationAnswer): void => void answer(e.requestId, a)
  const send = (): void => {
    if (page) return reply({ action: 'accept' })
    const content = formContent(fields, values)
    if (content) reply({ action: 'accept', content })
    else setTries((n) => n + 1)
  }
  const errorFor = (f: ElicitationField): string | undefined => {
    const v = values[f.key]
    const problem = tries > 0 && v !== undefined && !isBlank(v) ? fieldProblem(f, v) : null
    return problem ? problemText(f, problem) : undefined
  }
  return (
    <DecisionCard className="elicit" aria-label={headline(e.server, page)} {...cardKeys()}>
      <DcHead kind="plug" after={<span className="aside">{t('thread.elicit.mcpServer')}</span>}>
        {headline(e.server, page)}
      </DcHead>
      <div className="dc-quote el-msg">
        <Codes text={e.message} />
      </div>
      {e.url && <PageAddress url={e.url} />}
      {fields.length > 0 && (
        <div className="dc-fields" ref={form}>
          {fields.map((f) => (
            <Field
              key={f.key}
              f={f}
              value={values[f.key]}
              set={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
              error={errorFor(f)}
            />
          ))}
        </div>
      )}
      <HiddenNote of={e} />
      <UnattendedLine requestId={e.requestId} safe={t(page ? 'thread.elicit.signInSkipped' : 'thread.elicit.dismissed')} />
      <div className="dc-acts">
        <Button
          variant="primary"
          {...cardChoice(1, 'submit')}
          onClick={send}
          disabled={missing}
          {...keyTip(1, page ? t('thread.elicit.checkSite') : t('thread.elicit.sendTo', { server: e.server }))}
        >
          {page ? t('thread.elicit.openBrowser') : t('common.send')}
        </Button>
        <Button
          {...cardChoice(2)}
          onClick={() => reply({ action: 'decline' })}
          {...keyTip(2, t('thread.elicit.decline'))}
        >
          {t('thread.elicit.decline')}
        </Button>
        <Button
          {...cardChoice(3, 'safe')}
          onClick={() => reply({ action: 'cancel' })}
          {...keyTip(3, t('thread.elicit.dismiss'))}
        >
          {t('thread.elicit.dismiss')}
        </Button>
      </div>
    </DecisionCard>
  )
}
