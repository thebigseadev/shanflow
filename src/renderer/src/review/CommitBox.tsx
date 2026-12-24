// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { OpenRequest, UnpushedCommit } from '@shared/protocol'
import { RequestLink } from '../components/requests/RequestLink'
import { commitActionReasons, prHost, type CommitReceipt } from '../components/review/reviewLogic'
import { PushControl } from './PushControl'
import type { PushFlow } from '../components/changes/push/usePushFlow'
import { isCmdOrCtrl, isComposing } from '../components/lib/keyboard'
import { trace } from '../components/lib/trace'
import { FactDot } from '../components/lib/FactDot'
import { keyTip } from '../components/lib/chords'
import { useT } from '../i18n'
import { richT } from '../i18n/rich'

const log = trace('vcs')

const SUBJECT_GUIDELINE = 50

const GenerateGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round">
    <path fill="currentColor" stroke="none" d="M4 0.6L5.05 3.35L7.8 4.4L5.05 5.45L4 8.2L2.95 5.45L0.2 4.4L2.95 3.35Z" />
    <path d="M11.2 5.9l2.5 2.5L6.6 14l-3 .5.5-3z" />
    <path d="M10.4 7.1l2.5 2.5" />
  </svg>
)
const Caution = (): React.JSX.Element => (
  <svg fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 16 16">
    <path d="M8 5.5v3.5M8 11.2v.1M2.8 13h10.4a1 1 0 0 0 .87-1.5L8.87 2.5a1 1 0 0 0-1.74 0L1.93 11.5A1 1 0 0 0 2.8 13z" />
  </svg>
)

export function CommitBox({
  request,
  active = false,
  lastCommit,
  includedCount,
  hasRemote,
  gh,
  gitlab,
  branch,
  unpushed,
  unpushedCount,
  turnRunning,
  message,
  setMessage,
  onDraft,
  onCommit,
  onOpenPr,
  onClose,
  draftBusy,
  commitBusy,
  prBusy,
  buildNote,
  pushOpen,
  setPushOpen,
  push
}: {
  request: OpenRequest | null
  active?: boolean
  lastCommit: CommitReceipt | null
  includedCount: number
  hasRemote: boolean
  gh: boolean
  gitlab?: boolean | undefined
  branch: string | null
  unpushed: UnpushedCommit[]
  unpushedCount: number
  turnRunning: boolean
  message: string
  setMessage: (v: string) => void
  onDraft: () => void
  onCommit: (thenPush: boolean) => void
  onOpenPr: () => void
  onClose: () => void
  draftBusy: boolean
  commitBusy: boolean
  prBusy: boolean
  buildNote?: { kept: string; leftOut: string } | null
  pushOpen: boolean
  setPushOpen: (open: boolean) => void
  push: PushFlow
}): React.JSX.Element {
  const t = useT()
  const reasons = commitActionReasons({
    turnRunning,
    noneSelected: includedCount === 0,
    emptyMessage: message.trim().length === 0,
    hasRemote,
    gh,
    gitlab,
    branch,
    unpushedCount
  }, t)
  const commitDisabled = reasons.commit != null || commitBusy
  const draftDisabled = draftBusy || includedCount === 0 || turnRunning
  const prDisabled = reasons.pr != null || prBusy
  const firstLineLen = message.split('\n')[0]!.length

  const onMsgKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (isComposing(e) || !isCmdOrCtrl(e) || e.key !== 'Enter') return
    e.preventDefault()
    if (commitDisabled) return
    log('commit', { files: includedCount, via: 'chord' })
    onCommit(false)
  }

  const shipping = lastCommit != null
  const msgRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (active && !shipping) msgRef.current?.focus()
  }, [active, shipping])

  if (lastCommit != null)
    return (
      <ShipStep
        request={request}
        receipt={lastCommit}
        unpushed={unpushed}
        unpushedCount={unpushedCount}
        branch={branch}
        pushReason={reasons.push}
        gh={gh}
        pushOpen={pushOpen}
        setPushOpen={setPushOpen}
        push={push}
        prReason={reasons.pr}
        prBusy={prBusy}
        gitlab={gitlab}
        onOpenPr={onOpenPr}
        onClose={onClose}
      />
    )
  if (pushOpen || push.failure)
    return (
      <div className="commit-row">
        <div className="commit-actions">
          <PushControl
            unpushed={unpushed}
            unpushedCount={unpushedCount}
            branch={branch}
            reason={reasons.push}
            gh={gh}
            pushOpen={pushOpen}
            setPushOpen={setPushOpen}
            push={push}
          />
        </div>
      </div>
    )
  return (
    <div className="commit-fit">
      <div className="commit-row">
        <div className="commit-msg">
          <div className="cm-summary">
            <textarea
              ref={msgRef}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={onMsgKey}
              placeholder={t('review.commit.message.placeholder')}
              aria-label={t('review.commit.message.label')}
            />
            <span className={`cm-count${firstLineLen > SUBJECT_GUIDELINE ? ' over' : ''}`}>{firstLineLen}</span>
          </div>
          <button
            className={`cm-gen${draftBusy ? ' busy' : ''}`}
            disabled={draftDisabled}
            aria-disabled={draftDisabled}
            aria-busy={draftBusy}
            onClick={onDraft}
            data-tip={t('review.commit.draft.tip')}
            aria-label={t('review.commit.draft.label')}
          >
            <GenerateGlyph />
          </button>
        </div>
        <div className="commit-actions">
          <div className="commit-btns">
            <button className="cmt-btn" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              className="cmt-btn primary"
              disabled={commitDisabled}
              aria-disabled={commitDisabled}
              data-tip={reasons.commit ?? t('review.commit.button.tip')}
              {...(reasons.commit ? {} : keyTip('commit'))}
              onClick={() => {
                log('commit', { files: includedCount })
                onCommit(false)
              }}
            >
              {t('review.commit.button', { count: includedCount })}
            </button>
          </div>
          {buildNote && (
            <div className="build-note" role="status">
              <Caution />
              <span>
                {richT(t, 'review.commit.buildNote', { kept: <code>{buildNote.kept}</code>, leftOut: <code>{buildNote.leftOut}</code> })}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ShipStep({
  request,
  receipt,
  unpushed,
  unpushedCount,
  branch,
  pushReason,
  gh,
  pushOpen,
  setPushOpen,
  push,
  prReason,
  prBusy,
  gitlab,
  onOpenPr,
  onClose
}: {
  request: OpenRequest | null
  receipt: CommitReceipt
  unpushed: UnpushedCommit[]
  unpushedCount: number
  branch: string | null
  pushReason: string | null
  gh: boolean
  pushOpen: boolean
  setPushOpen: (open: boolean) => void
  push: PushFlow
  prReason: string | null
  prBusy: boolean
  gitlab?: boolean | undefined
  onOpenPr: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const prDisabled = prReason != null || prBusy
  return (
    <div className="commit-fit">
      <div className="commit-row">
        <div className="commit-saved" role="status">
          <svg className="cs-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8.5L6.5 12 13 4.5" />
          </svg>
          <span>
            {richT(t, 'review.ship.committed', {
              files: <b>{t('common.fileCount', { count: receipt.count })}</b>,
              sha: receipt.sha && (
                <>
                  <FactDot />
                  <span className="cs-sha">{receipt.sha}</span>
                </>
              )
            })}
          </span>
        </div>
        <div className="commit-btns">
          <button className="cmt-btn" onClick={onClose}>
            {t('common.done')}
          </button>
          <PushControl
            unpushed={unpushed}
            unpushedCount={unpushedCount}
            branch={branch}
            reason={pushReason}
            gh={gh}
            pushOpen={pushOpen}
            setPushOpen={setPushOpen}
            push={push}
          />
          <div className="pr-wrap">
            {request ? (
              <RequestLink className="cmt-btn" request={request} />
            ) : (
              <button
                className="cmt-btn"
                disabled={prDisabled}
                aria-disabled={prDisabled}
                data-tip={prReason ?? undefined}
                onClick={onOpenPr}
              >
                {t(prBusy ? 'review.pr.opening' : 'review.pr.open', prHost(gitlab))}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
