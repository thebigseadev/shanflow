// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import type { BranchInfo, OpenRequest, PrDraft, PrParticipant, UnpushedCommit } from '@shared/protocol'
import { RequestLink } from '../components/requests/RequestLink'
import { prHost, type CommitReceipt } from '../components/review/reviewLogic'
import { ChevronDown } from '../components/icons'
import { isComposing } from '../components/lib/keyboard'
import { escTailTakes } from '../components/lib/overlay/escape'
import { Facts } from '../components/lib/FactDot'
import { CommitBox } from './CommitBox'
import type { PushFlow } from '../components/changes/push/usePushFlow'
import { PrForm } from './PrForm'
import { VcsOutput } from './VcsOutput'
import { useT, type T } from '../i18n'
import { richT } from '../i18n/rich'

const Clock = (): React.JSX.Element => (
  <svg fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 16 16">
    <path d="M8 5v3l2 1.5" />
    <path d="M13.7 8A5.7 5.7 0 1 1 8 2.3c2.3 0 4.2 1.3 5.1 3.2" />
    <path d="M13.5 2.5v3h-3" />
  </svg>
)

export function CommitDock({
  request = null,
  fileCount,
  includedCount,
  hasRemote,
  gh,
  gitlab,
  branch,
  prBase,
  branches,
  participants,
  unpushedCount,
  turnRunning,
  open,
  setOpen,
  prOpen,
  setPrOpen,
  message,
  setMessage,
  onDraft,
  onCommit,
  onCreatePr,
  onLoadBranches,
  onLoadParticipants,
  onGeneratePr,
  draftBusy,
  commitBusy,
  prBusy,
  prDraftBusy,
  flash,
  error,
  lastCommit,
  newSinceOpen,
  onRefresh,
  buildNote,
  unpushed,
  pushOpen,
  setPushOpen,
  push
}: {
  request?: OpenRequest | null
  fileCount: number
  includedCount: number
  hasRemote: boolean
  gh: boolean
  gitlab?: boolean | undefined
  branch: string | null
  prBase?: string | undefined
  branches: BranchInfo[] | null
  participants: PrParticipant[] | null
  unpushedCount: number
  turnRunning: boolean
  open: boolean
  setOpen: (open: boolean) => void
  prOpen: boolean
  setPrOpen: (open: boolean) => void
  message: string
  setMessage: (v: string) => void
  onDraft: () => void
  onCommit: (thenPush: boolean) => void
  onCreatePr: (draft: PrDraft) => void
  onLoadBranches: () => void
  onLoadParticipants: () => void
  onGeneratePr: (base?: string) => Promise<{ title: string; body: string } | null>
  draftBusy: boolean
  commitBusy: boolean
  prBusy: boolean
  prDraftBusy: boolean
  flash: string | null
  error: string | null
  lastCommit: CommitReceipt | null
  unpushed: UnpushedCommit[]
  pushOpen: boolean
  setPushOpen: (open: boolean) => void
  push: PushFlow
  newSinceOpen?: number
  onRefresh?: () => void
  buildNote?: { kept: string; leftOut: string } | null
}): React.JSX.Element {
  const t = useT()

  const toggleRef = useRef<HTMLButtonElement>(null)
  const close = (): void => {
    setOpen(false)
    toggleRef.current?.focus()
  }
  const leavePr = (): void => (fileCount === 0 && lastCommit == null ? close() : setPrOpen(false))
  const onDockKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!open || e.key !== 'Escape' || e.defaultPrevented || isComposing(e)) return
    if (e.currentTarget.querySelector('.commit-body [aria-expanded="true"]')) return
    e.preventDefault()
    e.stopPropagation()
    if (escTailTakes(e)) return
    if (prOpen) leavePr()
    else close()
  }

  const head = headLine({ flash, shipping: lastCommit != null, included: includedCount, files: fileCount }, t)
  return (
    <div className={`rw-commit${open ? ' open' : ''}${prOpen ? ' pr-open' : ''}`} onKeyDown={onDockKey}>
      <button
        ref={toggleRef}
        className="commit-toggle"
        aria-expanded={open}
        aria-controls="commit-body"
        onClick={() => setOpen(!open)}
      >
        <b className="ct-commit">{t('review.commit.button.tip')}</b>
        <span className={`ct-sum${flash ? ' ok' : ''}`}>
          {head != null && <Facts text={head} />}
        </span>
        <b className="ct-pr">{t('review.pr.open', prHost(gitlab))}</b>
        <ChevronDown className="chev" />
      </button>
      <div className="commit-body" id="commit-body" role="region" aria-label={t('review.commit.button.tip')}>
        {!prOpen && (newSinceOpen ?? 0) > 0 && (
          <div className="commit-nudge" role="status">
            <Clock />
            <span>
              {richT(t, 'review.commitDock.stale', { changes: <b>{t('review.commitDock.newChanges', { count: newSinceOpen ?? 0 })}</b> })}
            </span>
            <button onClick={onRefresh}>{t('review.commitDock.refresh')}</button>
          </div>
        )}
        {error && <CommitError error={error} />}
        {prOpen && request && (
          <div className="pr-exists" role="status">
            <RequestLink request={request} />
          </div>
        )}
        {prOpen ? (
          <PrForm
            exists={request != null}
            gitlab={gitlab}
            branch={branch}
            startBase={prBase}
            branches={branches}
            participants={participants}
            busy={prBusy}
            draftBusy={prDraftBusy}
            onSubmit={onCreatePr}
            onCancel={leavePr}
            onGenerate={onGeneratePr}
            onLoadBranches={onLoadBranches}
            onLoadParticipants={onLoadParticipants}
          />
        ) : (
          <CommitBox
            request={request}
            active={open}
            lastCommit={lastCommit}
            includedCount={includedCount}
            hasRemote={hasRemote}
            gh={gh}
            gitlab={gitlab}
            branch={branch}
            unpushed={unpushed}
            unpushedCount={unpushedCount}
            turnRunning={turnRunning}
            message={message}
            setMessage={setMessage}
            onDraft={onDraft}
            onCommit={onCommit}
            onOpenPr={() => setPrOpen(true)}
            onClose={close}
            draftBusy={draftBusy}
            commitBusy={commitBusy}
            prBusy={prBusy}
            buildNote={buildNote ?? null}
            pushOpen={pushOpen}
            setPushOpen={setPushOpen}
            push={push}
          />
        )}
      </div>
    </div>
  )
}

function headLine(o: { flash: string | null; shipping: boolean; included: number; files: number }, t: T): string | null {
  if (o.flash) return o.flash
  if (o.shipping) return null
  if (o.files === 0) return t('review.commitDock.nothing')
  return t('review.commitDock.count', { included: o.included, files: o.files })
}

const REQUEST_URL = /https?:\/\/\S+\/(?:pull|merge_requests)\/\d+/

function CommitError({ error }: { error: string }): React.JSX.Element {
  const url = REQUEST_URL.exec(error)?.[0]
  const text = url ? error.replace(url, '').trim() : error
  const headline = text.split('\n', 1)[0]!
  const multiline = text.length > headline.length
  return (
    <div className="cmt-err" role="alert" data-tip={error}>
      <span className="x">✕</span>
      <span className="cmt-err-txt">{headline}</span>
      {url && (
        <a className="cmt-err-link" href={url} target="_blank" rel="noreferrer">
          {url.replace(/^https?:\/\//, '')}
        </a>
      )}
      {multiline && <VcsOutput text={error} />}
    </div>
  )
}
