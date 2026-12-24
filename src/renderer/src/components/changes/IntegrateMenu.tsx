// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { BranchChanges, OpenRequest, SessionWorktree, VcsState } from '@shared/protocol'
import { useStore } from '../../store'
import { sessionStatus } from '../../store/session-status'
import { OutGlyph } from '../requests/glyphs'
import { requestLabel, requestState } from '../requests/requestLabel'
import { useOpenRequest } from '../requests/useOpenRequest'
import { prHost } from '../review/reviewLogic'
import { prRow, type PrRow } from './prRow'
import { askPush } from './pushAsk'
import { useDismiss } from '../lib/overlay/useDismiss'
import { ladderYield } from '../lib/overlay/useAppPopover'
import { Send } from '../icons'
import { trace } from '../lib/trace'
import { FactDot } from '../lib/FactDot'
import { useT } from '../../i18n'
import { richT } from '../../i18n/rich'
import { Button } from '../controls'
import './integrate.css'

const log = trace('changes')

const unresolved = (base: string): BranchChanges => ({
  summary: { files: [], additions: 0, deletions: 0, isGit: false },
  base,
  mergeBase: null
})

function PrLinkRow({ request, onClick }: { request: OpenRequest; onClick: () => void }): React.JSX.Element {
  const t = useT()
  const state = requestState(request, t)
  return (
    <a className="m-row" role="menuitem" href={request.url} target="_blank" rel="noreferrer" onClick={onClick}>
      <span className="nm">
        {requestLabel(request, t)}
        <OutGlyph />
      </span>
      {state && (
        <span className="desc pr-what" {...(request.title ? { 'data-tip': request.title, 'data-tip-cut': '' } : {})}>
          {state}
          {request.title && (
            <>
              <FactDot />
              {request.title}
            </>
          )}
        </span>
      )}
    </a>
  )
}

interface PrRowProps {
  row: PrRow
  request: OpenRequest | null
  worktree: SessionWorktree
  gitlab: boolean | undefined
  onClick: () => void
  onClose: () => void
}

function PrRowButton({ row, request, worktree, gitlab, onClick, onClose }: PrRowProps): React.JSX.Element {
  const t = useT()
  if (row.link) return <PrLinkRow request={row.link} onClick={onClose} />
  return (
    <button className="m-row" role="menuitem" disabled={row.off} onClick={onClick}>
      <span className="nm">{row.name}</span>
      {row.reason ? (
        <span className="desc">{row.reason}</span>
      ) : (
        <span className="ip-egress">
          <Send />
          <span>
            {row.pushes && (
              <>
                {richT(t, 'review.integrate.pushes', { branch: <b>{worktree.branch}</b>, remote: <b>origin</b> })}
                <FactDot />
              </>
            )}
            {request ? requestLabel(request, t) : richT(t, 'review.integrate.prVs', { base: <b>{worktree.base}</b> }, prHost(gitlab))}
          </span>
        </span>
      )}
    </button>
  )
}

export function IntegrateMenu({
  sessionId,
  worktree,
  vcs,
  dirty,
  onCommit,
  onOpenPr
}: {
  sessionId: string
  worktree: SessionWorktree
  vcs: VcsState | null
  dirty: boolean
  onCommit: () => void
  onOpenPr: () => void
}): React.JSX.Element {
  const t = useT()
  const openReviewScoped = useStore((s) => s.openReviewScoped)
  const setCompareBase = useStore((s) => s.setCompareBase)
  const probe = useStore((s) => s.probeReviewVcs)
  const turnRunning = useStore((s) => sessionStatus(s, sessionId) === 'running')
  const [open, setOpen] = useState(false)
  const [facts, setFacts] = useState<BranchChanges | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const pr = useOpenRequest(sessionId, open)
  const turnedUp = useRef(false)
  useEffect(() => {
    turnedUp.current = pr.request != null
  }, [pr.request])

  const toggle = (): void => {
    if (open) {
      setOpen(false)
      return
    }
    log('integrate.open', { sid: sessionId, base: worktree.base })
    setOpen(true)
    setFacts(null)
    void probe(sessionId)
    window.api
      .getBranchChanges(sessionId, worktree.base)
      .then(setFacts)
      .catch(() => setFacts(unresolved(worktree.base)))
  }

  useDismiss(open, wrapRef, () => setOpen(false), { yieldWhen: ladderYield })

  const readBranchDiff = (): void => {
    log('integrate.branch-diff', { sid: sessionId, base: worktree.base })
    setOpen(false)
    openReviewScoped(sessionId, worktree.base)
  }
  const commitAndPr = (): void => {
    log('integrate.commit-pr', { sid: sessionId, dirty, unpushed: vcs?.unpushed.length })
    setOpen(false)
    if (dirty) return onCommit()
    if (!vcs?.unpushed.length) return onOpenPr()
    setCompareBase(sessionId, null)
    const onPushed = (): void => {
      if (!turnedUp.current) onOpenPr()
    }
    askPush({ sessionId, branch: vcs.branch ?? worktree.branch, commits: vcs.unpushed, onPushed })
  }

  const n = facts?.summary.files.length ?? 0
  return (
    <div className="int-wrap" ref={wrapRef}>
      <Button onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
        {t('review.integrate.button')}
      </Button>
      {open && (
        <div className="int-pop" role="menu" aria-label={t('review.integrate.label')}>
          <div className="ip-facts">
            {facts == null ? (
              '…'
            ) : facts.mergeBase == null ? (
              <>
                {richT(t, 'review.integrate.vs', { base: <b>{worktree.base}</b> })}
                <FactDot />
                {t('review.integrate.unresolved')}
              </>
            ) : (
              <>
                {richT(t, 'review.integrate.vs', { base: <b>{worktree.base}</b> })}
                <FactDot />
                {richT(t, 'review.integrate.mergeBase', { sha: <b>{facts.mergeBase.slice(0, 7)}</b> })}
                <FactDot />
                {t('review.integrate.stats', { count: n, add: String(facts.summary.additions), del: String(facts.summary.deletions) })}
              </>
            )}
          </div>
          <button className="m-row" role="menuitem" onClick={readBranchDiff}>
            <span className="nm">{t('review.integrate.read')}</span>
            <span className="desc">{t('review.integrate.readDesc')}</span>
          </button>
          <PrRowButton
            row={prRow({ dirty, turnRunning, vcs, facts, open: pr }, t)}
            request={pr.request}
            worktree={worktree}
            gitlab={vcs?.gitlab}
            onClick={commitAndPr}
            onClose={() => setOpen(false)}
          />
          <div className="m-foot">{t('review.integrate.foot')}</div>
        </div>
      )}
    </div>
  )
}
