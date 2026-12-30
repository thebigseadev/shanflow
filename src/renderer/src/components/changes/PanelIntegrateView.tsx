// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { CreatedRequests, OpenRequest, VcsState } from '@shared/protocol'
import { useDismiss } from '../lib/overlay/useDismiss'
import { RequestLink } from '../requests/RequestLink'
import { useOpenRequestRead } from '../requests/useOpenRequestRead'
import { ChevronDown } from '../icons'
import { PushConfirm } from './PushConfirm'
import { useT } from '../../i18n'
import { richT } from '../../i18n/rich'
import { Button } from '../controls'
import { prHost } from '../review/reviewLogic'

const hasPublish = (vcs: VcsState | null): boolean => !!vcs?.git && !vcs.remote && vcs.gh

function IntegrateRows({
  vcs,
  request,
  blocked,
  onPushRow,
  onPublish,
  onOpenPr,
  onClose
}: {
  vcs: VcsState | null
  request: OpenRequest | null
  blocked: boolean
  onPushRow: () => void
  onPublish: () => void
  onOpenPr: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const branch = vcs?.branch ?? 'HEAD'
  return (
    <div className="pi-menu" role="menu" aria-label={t('review.integrate.name')}>
      {!!vcs?.remote && vcs.unpushed.length > 0 && (
        <button className="pi-row" role="menuitem" onClick={onPushRow}>
          <span className="pi-nm">{t('review.push.button')}</span>
          <span className="pi-egress">
            <b>{branch}</b> → <b>origin</b>
          </span>
        </button>
      )}
      {hasPublish(vcs) && (
        <button className="pi-row" role="menuitem" disabled={blocked} onClick={onPublish}>
          <span className="pi-nm">{t('review.integrate.publish')}</span>
          <span className="pi-egress">{richT(t, 'review.integrate.newRepo', { branch: <b>{branch}</b> })}</span>
        </button>
      )}
      {request && <RequestLink className="pi-row pi-nm" role="menuitem" request={request} onClick={onClose} />}
      {!!vcs?.remote && !request && (
        <button className="pi-row" role="menuitem" onClick={onOpenPr}>
          <span className="pi-nm">{t('review.integrate.openPr', prHost(vcs?.gitlab))}</span>
          <span className="pi-egress">{richT(t, 'review.integrate.from', { branch: <b>{branch}</b> })}</span>
        </button>
      )}
    </div>
  )
}

export interface PanelIntegrateProps {
  sessionId: string | null
  vcs: VcsState | null
  pushBusy: boolean
  commitBlocked?: string | undefined
  onCommit: () => void
  onOpenPr: () => void
  onPush: () => void | Promise<unknown>
}

export function PanelIntegrateView({
  sessionId,
  vcs,
  pushBusy,
  commitBlocked,
  createdRequests,
  onCommit,
  onOpenPr,
  onPush
}: PanelIntegrateProps & { createdRequests?: CreatedRequests | undefined }): React.JSX.Element {
  const t = useT()
  const [pop, setPop] = useState<null | 'menu' | 'push'>(null)
  const ref = useRef<HTMLDivElement>(null)

  const { request } = useOpenRequestRead(sessionId, pop === 'menu', createdRequests)

  useDismiss(pop != null, ref, () => setPop(null))

  const branch = vcs?.branch ?? 'HEAD'
  const unpushed = vcs?.unpushed ?? []
  const hasCaret = !!vcs?.remote || hasPublish(vcs)

  const doPush = async (): Promise<void> => {
    await onPush()
    setPop(null)
  }

  return (
    <div className={`panel-integrate${pop ? ' open' : ''}`} ref={ref}>
      <div className="pi-actions">
        <div className="int-split">
          <Button
            className="int-btn"
            aria-disabled={!!commitBlocked}
            data-tip={commitBlocked}
            onClick={() => {
              if (commitBlocked) return
              setPop(null)
              onCommit()
            }}
          >
            {t('review.commit.button.tip')}
          </Button>
          {hasCaret && (
            <Button
              className="int-caret"
              aria-haspopup="menu"
              aria-expanded={pop === 'menu'}
              data-tip={t('review.integrate.name')}
              aria-label={t('review.integrate.caret')}
              onClick={() => setPop((p) => (p === 'menu' ? null : 'menu'))}
            >
              <ChevronDown />
            </Button>
          )}
        </div>
      </div>

      {pop === 'menu' && (
        <IntegrateRows
          vcs={vcs}
          request={request}
          onClose={() => setPop(null)}
          blocked={pushBusy}
          onPushRow={() => setPop('push')}
          onPublish={() => {
            setPop(null)
            void onPush()
          }}
          onOpenPr={() => {
            setPop(null)
            onOpenPr()
          }}
        />
      )}

      {pop === 'push' && (
        <PushConfirm
          className="push-confirm pi-push"
          branch={branch}
          commits={unpushed}
          busy={pushBusy}
          disabled={pushBusy}
          onPush={() => void doPush()}
          onCancel={() => setPop(null)}
        />
      )}
    </div>
  )
}
