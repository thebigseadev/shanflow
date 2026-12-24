// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { isolatedIn, PHONE_AVAILABLE, sessionRoot, type Session } from '@shared/protocol'
import { parseProviderModel } from '@shared/providers'
import { useStore } from '../../store'
import { vcsOf } from '../../store/slices/review-vcs'
import { asideTokens } from '../../store/aside-selectors'
import { sessionEngineOf } from '../../store/context-window'
import { remoteOffered } from '../../store/remote-status'
import { useCopyFeedback } from '../lib/clipboard'
import { lastBurnOf } from '../lib/burn'
import { Check, IsoMark } from '../icons'
import { useSessionMcp } from '../composer/useSessionMcp'
import { ContextPanel } from '../titlebar/ContextPanel'
import { contextReadout, fmtCount } from '../titlebar/context-readout'
import { RemoteSwitch } from '../titlebar/RemoteControl'
import { MobileRow } from './MobileRow'
import { Beside } from './Beside'
import { AddedFolderRows } from './AddedFolderRows'
import { FoldersPanel } from '../composer/FoldersPanel'
import { useFolders } from '../composer/folders'
import { useRosterMcp } from '../composer/useRosterMcp'
import { CardPop, McpSection, McpPop, SchedulePop, SchedulesSection, claudeRows, type OpenCtl } from './DetailsLists'
import { EngineCardPop, EngineMcpPop, engineRows } from './EngineMcp'
import { useRowSignIns } from '../mcp/useRowSignIns'
import { keyTip } from '../lib/chords'
import { useT } from '../../i18n'
import { Button } from '../controls'
import { prHost } from '../review/reviewLogic'
import { ProjectRequests } from '../requests/ProjectRequests'
import { RequestLink } from '../requests/RequestLink'
import { useOpenRequest } from '../requests/useOpenRequest'
import { RequestsSection } from '../requests/RequestsSection'

const G = ({ children }: { children: React.ReactNode }) => (
  <svg className="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)
const FolderGlyph = () => (
  <G>
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  </G>
)
const BranchGlyph = () => (
  <G>
    <circle cx="6" cy="5" r="2.5" />
    <circle cx="6" cy="19" r="2.5" />
    <circle cx="17" cy="5" r="2.5" />
    <path d="M6 7.5v9M17 7.5a7 7 0 0 1-7 7H8" />
  </G>
)
const DiffGlyph = () => (
  <G>
    <rect x="3" y="3" width="18" height="18" rx="2.5" />
    <path d="M12 7v6M9 10h6M9 17h6" />
  </G>
)
const Chev = () => (
  <svg className="chev" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.5}>
    <path d="M3.5 2l3 3-3 3" />
  </svg>
)

const leaf = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path

function WhereRows({ session, ctl }: { session: Session; ctl: OpenCtl }) {
  const iso = isolatedIn(session)
  const own = !!iso
  const root = sessionRoot(session)
  const branch = useStore((s) => iso?.branch ?? session.worktree?.branch ?? s.branches[session.id])
  const remote = useStore((s) => remoteOffered(s, session))
  const { copied, copy } = useCopyFeedback(() => root)
  const t = useT()
  return (
    <section className="dtl-sec">
      <button type="button" className={`dtl-row${copied ? ' copied' : ''}`} data-tip={t('chrome.details.copyRoot', { path: root })} onClick={copy}>
        {copied ? <Check className="g" /> : own ? <IsoMark className="g" /> : <FolderGlyph />}
        <span className="t">{t(own ? 'chrome.details.ownWorktree' : 'chrome.details.projectFolder')}</span>
        <span className="end">
          <span className="t">{leaf(root)}</span>
        </span>
      </button>
      {branch && (
        <div className="dtl-row">
          <BranchGlyph />
          <span className="t">{branch}</span>
        </div>
      )}
      <AddedFolderRows session={session} ctl={ctl} />
      {remote && <RemoteSwitch sessionId={session.id} />}
      {PHONE_AVAILABLE && <MobileRow sessionId={session.id} />}
    </section>
  )
}

function useSessionTotal(sessionId: string): { tokens: number; usd: number } | null {
  const usage = useStore((s) => s.usage[sessionId])
  const provider = useStore((s) => parseProviderModel(s.effectiveOptions(sessionId).model).provider)
  const asideSpent = useStore((s) => asideTokens(s.asides[sessionId]))
  if (!usage || provider || !(usage.costUsd > 0)) return null
  return { tokens: usage.tokens + asideSpent, usd: usage.costUsd }
}

function CostRow({ sessionId, ctl }: { sessionId: string; ctl: OpenCtl }) {
  const total = useSessionTotal(sessionId)
  const t = useT()
  if (!total) return null
  return (
    <section className="dtl-sec">
      <button
        type="button"
        className="dtl-row"
        aria-haspopup="dialog"
        aria-expanded={ctl.isOpen('cost')}
        data-tip={t('chrome.details.tokensEstimate', { count: total.tokens, n: fmtCount(total.tokens) })}
        onClick={(e) => ctl.toggle('cost', e.currentTarget)}
      >
        <span className="t">{t('chrome.details.cost')}</span>
        <Chev />
        <span className="end">${total.usd.toFixed(2)}</span>
      </button>
    </section>
  )
}

function CostPop({ sessionId, close }: { sessionId: string; close: () => void }) {
  const usage = useStore((s) => s.usage[sessionId])
  const ceiling = useStore((s) => s.effectiveOptions(sessionId).autoCompactCeiling)
  const compactAt = useStore((s) => s.effectiveOptions(sessionId).compactAt)
  const model = useStore((s) => s.effectiveOptions(sessionId).model)
  const lastBurn = useStore((s) => s.sessions.find((x) => x.id === sessionId)?.lastBurn)
  const engine = useStore((s) => sessionEngineOf(s, sessionId))
  const t = useT()
  if (!usage) return null
  return (
    <div className="context-panel" role="dialog" aria-label={t('chrome.ctx.panelLabel')}>
      <ContextPanel
        sessionId={sessionId}
        usage={usage}
        readout={contextReadout(usage, ceiling, engine, compactAt)}
        burn={lastBurnOf({ lastBurn }, usage, model ?? undefined)}
        onLeave={close}
      />
    </div>
  )
}

function ChangesSection({ session }: { session: Session }) {
  const sid = session.id
  const ch = useStore((s) => s.changes[sid])
  const vcs = useStore((s) => vcsOf(s, sid))
  const watch = useStore((s) => s.watchSessionChanges)
  const unwatch = useStore((s) => s.unwatchSessionChanges)
  const probe = useStore((s) => s.probeReviewVcs)
  const revealFacet = useStore((s) => s.revealFacet)
  const openReview = useStore((s) => s.openReview)
  const t = useT()
  useEffect(() => {
    watch(sid)
    void probe(sid)
    return () => unwatch(sid)
  }, [sid, watch, unwatch, probe])
  const { request } = useOpenRequest(sid, !!ch?.isGit)
  const listedBelow = useStore((s) => s.createdRequests.requests.some((r) => r.sessionId === sid && r.url === request?.url))
  if (!ch?.isGit) return null
  const own = !!isolatedIn(session)
  const files = ch.files.length
  const why = !vcs ? null : !vcs.remote ? t('chrome.details.noRemote') : !vcs.gh ? t('chrome.details.needsGh', prHost(vcs.gitlab)) : null
  return (
    <section className="dtl-sec">
      <div className="dtl-sh" data-tip={own ? undefined : t('chrome.details.othersEdits')}>
        {t(own ? 'chrome.details.changes' : 'chrome.details.changesInFolder')}
      </div>
      <div className="dtl-ch">
        {files > 0 ? (
          <button type="button" className="dtl-row" data-tip={t('chrome.details.openChanges')} {...keyTip('rail.changes')} onClick={() => revealFacet('changes')}>
            <DiffGlyph />
            <span className="t">
              <span className="add">+{ch.additions}</span> <span className="del">−{ch.deletions}</span>
            </span>
            <span className="end">
              {t('common.fileCount', { count: files })}
            </span>
          </button>
        ) : (
          <div className="dtl-row">
            <DiffGlyph />
            <span className="t q">{t('chrome.details.noChanges')}</span>
          </div>
        )}
        {request && !listedBelow && <RequestLink className="btn sm" request={request} />}
        {files > 0 && !request && (
          <Button
            small
            aria-disabled={!!why}
            data-tip={why ?? undefined}
            onClick={() => {
              if (!why) void openReview('pr')
            }}
          >
            {t('chrome.details.draftPr', prHost(vcs?.gitlab))}
          </Button>
        )}
      </div>
    </section>
  )
}

export function DetailsPanel({ sessionId }: { sessionId: string }) {
  const session = useStore((s) => s.sessions.find((x) => x.id === sessionId))
  const engine = useStore((s) => sessionEngineOf(s, sessionId))
  const claude = engine === 'claude'
  const mcp = useSessionMcp(true)
  const roster = useRosterMcp(!claude)
  const signIns = useRowSignIns(session?.projectId, sessionId, sessionId)
  const reread = roster.roster
  useEffect(() => {
    if (reread) signIns.reported(reread.servers)
  }, [reread])
  const openMcp = useStore((s) => s.openMcp)
  const folders = useFolders(sessionId)
  const [open, setOpen] = useState<{ key: string; anchor: HTMLElement } | null>(null)
  useEffect(() => setOpen(null), [sessionId])
  const anchored = !open?.key.startsWith('dir:') || folders.dirs.includes(open.key.slice(4))
  useEffect(() => {
    if (!anchored) setOpen(null)
  }, [anchored])
  if (!session) return null
  const close = (): void => setOpen(null)
  const ctl: OpenCtl = {
    isOpen: (key) => open?.key === key,
    toggle: (key, anchor) => setOpen((o) => (o?.key === key ? null : { key, anchor }))
  }
  const pop = (key: string): React.ReactNode => {
    if (key === 'cost') return <CostPop sessionId={sessionId} close={close} />
    if (key === 'mcp') return claude ? <McpPop mcp={mcp} close={close} /> : <EngineMcpPop mcp={roster} sessionId={sessionId} close={close} />
    if (key.startsWith('card:')) return claude ? <CardPop mcp={mcp} name={key.slice(5)} /> : <EngineCardPop mcp={roster} name={key.slice(5)} />
    if (key === 'requests') return <ProjectRequests projectId={session.projectId} onClose={close} />
    if (key.startsWith('dir:')) return <FoldersPanel folders={folders} />
    return <SchedulePop session={session} id={key.slice(4)} close={close} />
  }
  return (
    <div className="dtl-body">
      <WhereRows session={session} ctl={ctl} />
      {claude && <CostRow sessionId={sessionId} ctl={ctl} />}
      <McpSection
        rows={claude ? claudeRows(mcp, signIns) : engineRows(roster, signIns)}
        ctl={ctl}
        {...(engine === 'antigravity' ? { onEdit: () => openMcp({ mode: 'roster', sessionId }) } : {})}
      />
      <SchedulesSection session={session} ctl={ctl} />
      <ChangesSection session={session} />
      <RequestsSection key={sessionId} sessionId={sessionId} projectId={session.projectId} wholeOpen={ctl.isOpen('requests')} onWhole={(anchor) => ctl.toggle('requests', anchor)} />
      {open && (
        <Beside anchor={open.anchor} onClose={close} className={open.key.startsWith('card:') ? 'dtl-card' : undefined}>
          {pop(open.key)}
        </Beside>
      )}
    </div>
  )
}
