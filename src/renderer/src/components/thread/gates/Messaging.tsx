// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { FamilyRelation, SendOutcome } from '@shared/protocol'
import { formatClock } from '@shared/schedule-time'
import type { ThreadItem } from '../../../store'
import { absoluteTime } from '../../../store'
import { SentPlane } from '../../icons'
import { copyText } from '../../lib/clipboard'
import { FactDot } from '../../lib/FactDot'
import { hasReceipt } from '../undrawn'
import { SessionName } from '../SessionName'
import { DcHead, DcRecord, DecisionCard, withInlineCode } from './DecisionCard'
import { SentMessage } from './SentMessage'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { Button } from '../../controls'

type SentItem = Extract<ThreadItem, { role: 'sent' }>
type ActionItem = Extract<ThreadItem, { role: 'action' }>
type BlockedItem = Extract<ThreadItem, { role: 'blocked' }>

interface Receipt {
  targetId?: string | undefined
  targetTitle: string
  title?: string | undefined
  outcome: SendOutcome
  at?: number | undefined
  declined?: boolean | undefined
  trusted?: boolean | undefined
  relation?: FamilyRelation | undefined
  body?: string | undefined
}

export function SentRow({ item }: { item: SentItem }) {
  return <SentRecord receipt={item} />
}

const SESSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function SendReceipt({ item }: { item: ActionItem }) {
  const { card, send, sent } = item
  const recipient = card.recipient ?? card.subtitle
  if (!hasReceipt(item)) return null
  const to = send ?? sent
  return (
    <SentRecord
      receipt={{
        targetId: to?.targetId ?? (SESSION_ID.test(recipient) ? recipient : undefined),
        targetTitle: to?.targetTitle ?? recipient,
        title: card.headline,
        outcome: send?.outcome ?? sent?.outcome ?? (card.resultLabel === 'queued' ? 'queued' : 'started'),
        at: send?.at ?? sent?.at,
        declined: send?.declined,
        trusted: send ? send.trusted : sent?.trusted,
        relation: send ? send.relation : sent?.relation,
        body: item.output.trim() || undefined
      }}
    />
  )
}

function openTrust(): void {
  const pill = document.querySelector<HTMLButtonElement>('.trust-pill')
  if (pill?.getAttribute('aria-expanded') !== 'true') pill?.click()
}

function RouteWord({ trusted, relation }: Pick<Receipt, 'trusted' | 'relation'>) {
  const t = useT()
  if (relation)
    return (
      <span className="rel" data-tip={t('thread.sent.familyWhy')}>
        {t('thread.sent.relation', { relation })}
      </span>
    )
  if (!trusted) return null
  const why = t('thread.sent.trustedWhy')
  return (
    <button type="button" className="sent-trust" data-tip={why} aria-label={why} onClick={openTrust}>
      {t('thread.sent.trusted')}
    </button>
  )
}

const WAIT_TIP: Partial<Record<SendOutcome, 'thread.sent.heldTip' | 'thread.sent.cantSteerTip'>> = {
  held: 'thread.sent.heldTip',
  cantSteer: 'thread.sent.cantSteerTip'
}

function OutcomeWord({ outcome }: { outcome: SendOutcome }) {
  const t = useT()
  if (outcome === 'started') return null
  if (outcome === 'steered') return <span className="act-stat">{t('thread.sent.steered')}</span>
  const tip = WAIT_TIP[outcome]
  return (
    <span className="act-stat" data-tip={tip ? t(tip) : undefined}>
      {t('thread.sent.queued')}
    </span>
  )
}

export function SentStandIn({ targetId, targetTitle, title, body }: Pick<Receipt, 'targetId' | 'targetTitle' | 'title' | 'body'>) {
  return <SentRecord receipt={{ targetId, targetTitle, title, body, outcome: 'started' }} standIn />
}

function SentRecord({ receipt, standIn }: { receipt: Receipt; standIn?: boolean }) {
  const t = useT()
  const { targetId, targetTitle, title, outcome, at, declined, trusted, relation, body } = receipt
  const key = openKey(targetTitle, title)
  const [open, setOpen] = useState(() => openedOnSend.has(key))
  useEffect(() => {
    if (!standIn) openedOnSend.delete(key)
  }, [key, standIn])
  return (
    <div className="act sent">
      <div className="act-h">
        <SentPlane />
        <span className="act-verb">{t('thread.sent.sentTo')}</span>
        <span className="act-target obj">
          <SessionName id={targetId} title={targetTitle} />
        </span>
        <span className="act-status">
          <RouteWord trusted={trusted} relation={relation} />
          {declined ? (
            <span className="act-stat sent-declined">{t('thread.sent.declined')}</span>
          ) : (
            <OutcomeWord outcome={outcome} />
          )}
          {at !== undefined && (
            <span className="act-stat" data-tip={absoluteTime(at)}>
              {formatClock(at)}
            </span>
          )}
        </span>
      </div>
      {(title || body) && <SentMessage title={title} body={body} open={open} onToggle={() => setOpen(!open)} />}
    </div>
  )
}

const openedOnSend = new Set<string>()

const openKey = (targetTitle: string, title: string | undefined): string => `${targetTitle}\n${title ?? ''}`

export function keepOpenOnSend(targetTitle: string, title: string | undefined): void {
  openedOnSend.add(openKey(targetTitle, title))
}

export function BlockedCard({ item }: { item: BlockedItem }) {
  const t = useT()
  const [dismissed, setDismissed] = useState(false)
  if (dismissed)
    return (
      <DcRecord kind="send">
        {t('thread.sent.notSent')}
        <FactDot />
        {richT(t, 'thread.blocked.closedRecord', { name: <b>{item.targetTitle}</b> })}
      </DcRecord>
    )
  return (
    <DecisionCard tone="msg danger" className="msgcard blocked" aria-label={t('thread.blocked.label')}>
      <DcHead kind="closed" after={<span className="aside">{t('thread.blocked.cantSend')}</span>}>
        {t('thread.blocked.title', { name: item.targetTitle })}
      </DcHead>
      <div className="dc-note">{t('thread.blocked.note')}</div>
      <div className="dc-quote void">{withInlineCode(item.body)}</div>
      <div className="dc-acts">
        <Button onClick={() => copyText(item.body)}>{t('thread.blocked.copyDraft')}</Button>
        <Button onClick={() => setDismissed(true)}>{t('thread.elicit.dismiss')}</Button>
      </div>
    </DecisionCard>
  )
}
