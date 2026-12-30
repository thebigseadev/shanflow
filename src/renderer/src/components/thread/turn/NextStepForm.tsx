// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { NextStep, NextStepButton } from '@shared/protocol'
import { nextStepReplyLabel, nextStepReplyText } from '@shared/next-step'
import { useStore } from '../../../store'
import { onTrust } from '../../../store/slices/folder-trust'
import { vcsOf } from '../../../store/slices/review-vcs'
import { useThreadSession } from '../thread-engine'
import { useT } from '../../../i18n'
import { trace } from '../../lib/trace'
import { FactDot } from '../../lib/FactDot'
import { Button } from '../../controls'
import { prHost } from '../../review/reviewLogic'

const log = trace('thread')

const CLICKED_KEY = 'nextStep.clicked'
const CLOSED_KEY = 'nextStep.closed'

function stored(key: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(raw) ? (raw as string[]) : []
  } catch {
    return []
  }
}

const remember = (key: string, id: string): void =>
  localStorage.setItem(key, JSON.stringify([...stored(key), id].slice(-200)))

function EyeOff() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z" />
      <circle cx="8" cy="8" r="1.8" />
      <path d="M3 13 13 3" />
    </svg>
  )
}

function Cross() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </svg>
  )
}

function PullRequest() {
  return (
    <svg className="ic" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <circle cx="11.5" cy="12.5" r="1.5" />
      <path d="M4.5 5v6" />
      <path d="M11.5 11V6.5a2 2 0 0 0-2-2H7" />
      <path d="M8.5 3 7 4.5 8.5 6" />
    </svg>
  )
}

export function NextStepForm({
  id,
  step,
  settled,
  hold
}: {
  id: string
  step: NextStep
  settled: boolean
  hold: boolean
}) {
  const t = useT()
  const sessionId = useThreadSession()
  const canPr = useStore((s) => s.sessions.find((x) => x.id === sessionId)?.worktree != null)
  const gitlab = useStore((s) => vcsOf(s, sessionId)?.gitlab)
  const probed = useStore((s) => vcsOf(s, sessionId) != null)
  useEffect(() => {
    if (canPr && !probed) void useStore.getState().probeReviewVcs(sessionId)
  }, [canPr, probed, sessionId])
  const [done, setDone] = useState(() => stored(CLICKED_KEY).includes(id))
  const [closed, setClosed] = useState(() => stored(CLOSED_KEY).includes(id))
  const [replied, setReplied] = useState(false)
  const queued = useStore((s) => !!s.queueView[sessionId]?.items.some((q) => nextStepReplyLabel(step, q.text)))
  const suggest = useStore((s) => s.suggestNextSteps)
  const setSuggest = useStore((s) => s.setSuggestNextSteps)
  const buttons = done ? [] : step.buttons.filter((b) => 'label' in b || canPr)

  const press = (b: NextStepButton): void => {
    log('next-step', { sessionId, id, button: 'label' in b ? 'reply' : b.action })
    if ('label' in b) {
      const { sessionTrusted, sendComposed } = useStore.getState()
      return onTrust(sessionTrusted(sessionId), () => {
        setReplied(true)
        void sendComposed({ sessionId, text: nextStepReplyText(step, b.label) })
      })
    }
    remember(CLICKED_KEY, id)
    setDone(true)
    void useStore.getState().openReview('pr')
  }

  const close = (): void => {
    log('next-step', { sessionId, id, button: 'close' })
    remember(CLOSED_KEY, id)
    setClosed(true)
  }

  if (replied || queued || closed || (settled && !done)) return null
  if (!suggest && !done)
    return (
      <div className={`nx-gone${hold ? ' drain-hold' : ''}`}>
        {t('thread.next.hidden')}
        <FactDot />
        <button className="nx-link" onClick={() => setSuggest(true)}>
          {t('thread.next.showAgain')}
        </button>
      </div>
    )

  return (
    <div
      className={`dc next${hold ? ' drain-hold' : ''}`}
      role="group"
      aria-label={t('thread.next.label')}
    >
      <div className="nx-body">
        <span className="nx-ctl">
          {!done && (
            <button
              className="nx-hide"
              aria-label={t('thread.next.hideLabel')}
              data-tip={t('thread.next.hideTip')}
              onClick={() => setSuggest(false)}
            >
              <EyeOff />
            </button>
          )}
          <button className="nx-close" aria-label={t('common.close')} data-tip={t('common.close')} onClick={close}>
            <Cross />
          </button>
        </span>
        {step.recap}
      </div>
      <div className="dc-head">{step.ask}</div>
      {buttons.length > 0 && (
        <div className="dc-acts">
          {buttons.map((b, i) => (
            <Button key={i} variant={i === 0 ? 'default' : 'secondary'} onClick={() => press(b)}>
              {'label' in b ? (
                b.label
              ) : (
                <>
                  <PullRequest />
                  {t('thread.next.openPr', prHost(gitlab))}
                </>
              )}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
