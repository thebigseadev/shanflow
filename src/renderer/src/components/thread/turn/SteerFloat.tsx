// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import { useStore, type ThreadItem } from '../../../store'
import { prefersReducedMotion, steerTraitsOf } from '../../../store/helpers'
import { Check, Clock, SendNow, TakeBack } from '../../icons'
import { trace } from '../../lib/trace'
import { useT } from '../../../i18n'
import { InlineImage } from '../prose/InlineImage'

const log = trace('steer')

type UserItem = Extract<ThreadItem, { role: 'user' }>
const isInFlight = (it: ThreadItem): it is UserItem => it.role === 'user' && !!it.steer

const RECEIPT_DWELL_MS = 1600
const OUT_MS = 320

export function SteerFloat({ sessionId }: { sessionId: string }) {
  const items = useStore((s) => s.threads[sessionId])
  const withdrawable = useStore((s) => steerTraitsOf(s, sessionId).withdrawable)
  const sendSteersNow = useStore((s) => s.sendSteersNow)
  const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set())
  const inFlight = (items?.filter(isInFlight) ?? []).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
  if (!inFlight.length) return null

  const sendNow = (): void => {
    log('send-now', { sid: sessionId, n: inFlight.length })
    setSent(new Set([...sent, ...inFlight.map((it) => it.id)]))
    void sendSteersNow(sessionId)
  }

  return (
    <div className="steer-float" aria-live="polite">
      <div className="sf-stack">
        {inFlight.map((it) => (
          <FloatItem
            key={it.id}
            sessionId={sessionId}
            item={it}
            tools={withdrawable && !it.answer}
            sending={sent.has(it.id)}
            onSendNow={sendNow}
          />
        ))}
      </div>
    </div>
  )
}

function SteerBody({ item }: { item: UserItem }) {
  return (
    <>
      {!!item.images?.length && (
        <div className="pc-imgs">
          {item.images.map((src, i) => (
            <InlineImage key={i} src={src} />
          ))}
        </div>
      )}
      {item.text && <div className="sf-text">{item.text}</div>}
    </>
  )
}

interface FloatItemProps {
  sessionId: string
  item: UserItem
  tools: boolean
  sending: boolean
  onSendNow: () => void
}

function FloatItem({ sessionId, item, tools, sending, onSendNow }: FloatItemProps) {
  const t = useT()
  const finishSteerFold = useStore((s) => s.finishSteerFold)
  const takeBackSteer = useStore((s) => s.takeBackSteer)
  const [phase, setPhase] = useState<'enter' | 'in' | 'out'>('enter')
  const spawnedAt = useRef(Date.now())
  const taken = item.steer === 'folding'

  useEffect(() => {
    if (prefersReducedMotion()) {
      setPhase('in')
      return
    }
    const raf = requestAnimationFrame(() => setPhase('in'))
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    if (!taken) return
    const remaining = Math.max(0, RECEIPT_DWELL_MS - (Date.now() - spawnedAt.current))
    const outAt = window.setTimeout(() => setPhase('out'), remaining)
    const settleAt = window.setTimeout(() => {
      log('float-settle', { sid: sessionId, id: item.id })
      finishSteerFold(sessionId, item.id)
    }, remaining + OUT_MS)
    return () => {
      window.clearTimeout(outAt)
      window.clearTimeout(settleAt)
    }
  }, [taken, sessionId, item.id, finishSteerFold])

  const takeBack = async (): Promise<void> => {
    log('take-back', { sid: sessionId, id: item.id })
    setPhase('out')
    if (!(await takeBackSteer(sessionId, item.id))) setPhase('in')
  }

  const live = !taken && !sending && phase !== 'out'
  return (
    <div className={`sf-item${phase === 'in' ? ' in' : phase === 'out' ? ' out' : ''}`}>
      <SteerBody item={item} />
      <div className="sf-line">
        <span
          className="sf-wait"
          role="img"
          aria-label={taken ? t('thread.steer.taken') : t('thread.steer.waits')}
          data-tip={taken ? undefined : t('thread.steer.waits')}
        >
          {taken ? <Check /> : <Clock />}
        </span>
        {tools && (
          <span className={`sf-tools${live ? '' : ' spent'}`}>
            <button aria-label={t('thread.steer.sendNow')} data-tip={t('thread.steer.sendNow')} onClick={onSendNow}>
              <SendNow />
            </button>
            <button
              aria-label={t('thread.steer.takeBack')}
              data-tip={t(item.from ? 'thread.steer.backToQueue' : 'thread.steer.takeBack')}
              onClick={() => void takeBack()}
            >
              <TakeBack />
            </button>
          </span>
        )}
      </div>
    </div>
  )
}
