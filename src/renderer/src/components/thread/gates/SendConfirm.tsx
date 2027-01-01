// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { withCodes } from '@shared/card-values'
import type { SendCheckIn } from '@shared/protocol'
import type { ThreadItem } from '../../../store'
import { useStore } from '../../../store'
import { turnUnderWay } from '../../../store/session-status'
import { replySuffix } from '../reply-label'
import { FactDot, Facts } from '../../lib/FactDot'
import { UnattendedLine } from './UnattendedLine'
import { useOwnProjectId } from './useOwnProjectId'
import { DcHead, DcRecord, DecisionCard } from './DecisionCard'
import { HiddenNote } from './HiddenCodes'
import { keepOpenOnSend, SentStandIn } from './Messaging'
import { SentMessage } from './SentMessage'
import { keyTip } from './approval-copy'
import { cardChoice, cardKeys } from './card-keys'
import { getT, useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { Button } from '../../controls'

type ConfirmItem = Extract<ThreadItem, { role: 'confirm' }>

export function SendConfirm({ item }: { item: ConfirmItem }) {
  const t = useT()
  const answer = useStore((s) => s.answerSendConfirm)
  const ownProjectId = useOwnProjectId()
  const targetWorks = useStore((s) => turnUnderWay(s, item.targetId))
  const [trust, setTrust] = useState(false)
  const [open, setOpen] = useState(false)
  const pending = item.status === 'pending'
  if (item.status === 'sent') return <SentStandIn targetId={item.targetId} targetTitle={item.targetTitle} title={item.title} body={item.body} />

  if (!pending)
    return (
      <DcRecord kind="send">
        {t('thread.sent.notSent')}
        <FactDot />
        <b>{item.targetTitle}</b>
      </DcRecord>
    )

  const where = item.projectId === ownProjectId ? t('thread.pick.thisProject') : item.projectName
  const sub = `${where}${replySuffix(item.needsResponse)}`.replace(/^ · /, '')
  return (
    <DecisionCard tone="msg" className="send-confirm" aria-label={t('thread.confirm.label')} {...cardKeys()}>
      <DcHead
        kind="send"
        after={
          sub && (
            <span className="sub">
              <Facts text={sub} />
            </span>
          )
        }
      >
        {t('thread.confirm.title', { name: item.targetTitle })}
      </DcHead>
      <SentMessage title={item.title && withCodes(item.title)} body={withCodes(item.body)} open={open} onToggle={() => setOpen(!open)} />
      <HiddenNote of={[item.targetTitle, item.title, item.body]} />
      {targetWorks && (
        <div className="dc-note how">{t(item.delivery === 'steer' ? 'thread.confirm.steers' : 'thread.confirm.queues')}</div>
      )}
      {!item.checkIn && !item.mentioned && (
        <label
          className="dc-check send-trust"
          data-tip={t('thread.confirm.trustTip')}
        >
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
          {t('thread.confirm.trust', { name: item.targetTitle })}
        </label>
      )}
      {item.mentioned && (
        <div className="dc-note nonbypass">{t('thread.confirm.mentioned', { mention: item.mentioned, name: item.targetTitle })}</div>
      )}
      <ConfirmFoot item={item} />
      <UnattendedLine requestId={item.requestId} safe={t('thread.sent.notSent')} />
      <div className="dc-acts">
        <Button
          variant="primary"
          {...cardChoice(1)}
          onClick={() => {
            if (open) keepOpenOnSend(item.targetTitle, item.title)
            answer(item.requestId, true, trust)
          }}
          {...keyTip(1, t('common.send'))}
        >
          {t('common.send')}
        </Button>
        <Button
          {...cardChoice(2, 'safe')}
          onClick={() => answer(item.requestId, false)}
          {...keyTip(2, t('common.cancel'))}
        >
          {t('common.cancel')}
        </Button>
      </div>
    </DecisionCard>
  )
}

function checkInText(c: SendCheckIn, targetTitle: string): string {
  return c.reason === 'loop'
    ? getT()('thread.confirm.checkInLoop', { count: String(c.count) })
    : getT()('thread.confirm.checkInTurn', { count: String(c.count), name: targetTitle })
}

function ConfirmFoot({ item }: { item: ConfirmItem }) {
  const t = useT()
  if (!item.checkIn) return null
  return (
    <div
      className="dc-note nonbypass"
      data-tip={t('thread.confirm.checkInTip')}
    >
      {checkInText(item.checkIn, item.targetTitle)}
    </div>
  )
}
