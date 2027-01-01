// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore, formatTokens, relAgo, cacheHitPct } from '../store'
import { sessionStatus } from '../store/session-status'
import type { UsageCaps, UsageFilters, UsageProjectRollup, UsageSessionRow } from '@shared/protocol'
import { FilterMenu, WINDOW_LABEL } from './insights/filters'
import { FactDot, Facts } from './lib/FactDot'
import { dotClass } from './lib/presence'
import { useT } from '../i18n'
import { NODE, withNodes } from '../i18n/rich'
import { tokensLabel } from './titlebar/context-readout'

function SessionRow({ row, caps }: { row: UsageSessionRow; caps: UsageCaps }): React.JSX.Element {
  const status = useStore((s) => (row.sessionId ? sessionStatus(s, row.sessionId) : undefined))
  const dot = dotClass(status ?? 'idle')
  const t = useT()
  const ago = relAgo(row.lastActiveAt)
  const recency = row.archived ? t('chrome.usage.closedAgo', { ago }) : ago
  return (
    <div className={`dt-row${row.archived ? ' muted' : ''}`}>
      <span className="c-name">
        <span className={`s-dot ${dot}`} />
        <span className="c-sess">
          <span className="c-sess-t">{row.title}</span>
          <span className="c-sess-sub">
            <Facts text={recency} />
          </span>
        </span>
      </span>
      <span className="c-num">{formatTokens(row.tokens)}</span>
      {caps.cacheReads && <span className="c-num c-cache">{cacheHitPct(row.cacheReadInputTokens, row.totalInputTokens)}</span>}
      {caps.compactions && <span className="c-num c-comp">{row.compactions}</span>}
      <span className="c-num c-model">{row.lastModel ?? '—'}</span>
    </div>
  )
}

function ProjectUsage({ project, caps }: { project: UsageProjectRollup; caps: UsageCaps }): React.JSX.Element {
  const tableClass = `dtable usage-table${caps.cacheReads ? '' : ' no-cache'}${caps.compactions ? '' : ' no-comp'}`
  const t = useT()
  const active = withNodes(t('chrome.usage.active', { n: NODE[0] }), <b>{project.sessionsActive}</b>)
  const closed = withNodes(t('chrome.usage.closed', { n: NODE[0] }), <b>{project.sessions - project.sessionsActive}</b>)
  return (
    <>
      <div className="metrics">
        <div className="metric">
          <div className="m-label">
            {t('chrome.usage.totalTokens')}
            <span className="m-help" data-tip={t('chrome.usage.totalTokensTip')}>
              i
            </span>
          </div>
          <div className="m-value">{formatTokens(project.tokens)}</div>
          <div className="m-sub">
            {withNodes(t('chrome.usage.across', { count: project.sessions, n: NODE[0] }), <b>{project.sessions}</b>)}
            <FactDot />
            {active}
            <FactDot />
            {closed}
          </div>
        </div>

        <div className="metric">
          <div className="m-label">
            {t('chrome.palette.scope.sessions')}
            <span className="m-help" data-tip={t('chrome.usage.sessionsTip')}>
              i
            </span>
          </div>
          <div className="m-value">{project.sessions}</div>
          <div className="m-sub">
            {active}
            <FactDot />
            {closed}
          </div>
        </div>

        {caps.cacheReads && (
          <div className="metric">
            <div className="m-label">
              {t('chrome.usage.cacheHit')}
              <span className="m-help" data-tip={t('chrome.usage.cacheHitTip')}>
                i
              </span>
            </div>
            <div className="m-value">{cacheHitPct(project.cacheReadInputTokens, project.totalInputTokens)}</div>
            <div className="m-sub">{t('chrome.usage.fromCache')}</div>
          </div>
        )}

        {caps.compactions && (
          <div className="metric">
            <div className="m-label">
              {t('chrome.usage.compactions')}
              <span className="m-help" data-tip={t('chrome.usage.compactionsTip')}>
                i
              </span>
            </div>
            <div className="m-value">{project.compactions}</div>
            <div className="m-sub">{t('chrome.usage.secondaryStat')}</div>
          </div>
        )}
      </div>

      <section className="dash-sec">
        <div className="sec-h">
          <span className="sec-t">{t('chrome.usage.bySession')}</span>
          <span className="sec-note">
            {t('chrome.usage.everySession')}
            <FactDot />
            {t('chrome.usage.closedIncluded')}
            <FactDot />
            {t('chrome.usage.sortedByTokens')}
          </span>
        </div>
        <div className={tableClass}>
          <div className="dt-head">
            <span className="c-name">{t('chrome.files.session')}</span>
            <span className="c-num">{t('chrome.usage.tokens')}</span>
            {caps.cacheReads && <span className="c-num c-cache">{t('chrome.usage.cacheHit')}</span>}
            {caps.compactions && <span className="c-num c-comp">{t('chrome.usage.compactions')}</span>}
            <span className="c-num c-model">{t('chrome.usage.lastModel')}</span>
          </div>
          {project.rows.map((row) => (
            <SessionRow key={row.agentSessionId} row={row} caps={caps} />
          ))}
          <div className="dt-foot">
            <span className="c-name">{t('chrome.search.nSessions', { n: project.rows.length })}</span>
            <span className="c-num">{formatTokens(project.tokens)}</span>
            {caps.cacheReads && (
              <span className="c-num c-cache">{cacheHitPct(project.cacheReadInputTokens, project.totalInputTokens)}</span>
            )}
            {caps.compactions && <span className="c-num c-comp">{project.compactions}</span>}
            <span className="c-num c-model" />
          </div>
        </div>
        <p className="dash-foot">
          {withNodes(t('chrome.usage.footTokens', { term: NODE[0] }), <b>{t('chrome.usage.tokens')}</b>)}{' '}
          {caps.cacheReads && (
            <>
              {withNodes(t('chrome.usage.footCache', { term: NODE[0] }), <b>{t('chrome.usage.cacheHit')}</b>)}{' '}
            </>
          )}
          {caps.compactions && (
            <>
              {withNodes(t('chrome.usage.footCompactions', { term: NODE[0] }), <b>{t('chrome.usage.compactions')}</b>)}{' '}
            </>
          )}
          {withNodes(t('chrome.usage.footClosed', { term: NODE[0] }), <b>{t('chrome.usage.closedTerm')}</b>)}
        </p>
      </section>
    </>
  )
}

export function UsageDetail(): React.JSX.Element {
  const projectId = useStore((s) => s.usageProjectId)
  const stats = useStore((s) => s.usageStats)
  const loading = useStore((s) => s.usageStatsLoading)
  const filters = useStore((s) => s.usageFilters)
  const load = useStore((s) => s.loadUsageStats)
  const openDashboard = useStore((s) => s.openDashboard)
  const t = useT()

  const project = stats?.byProject.find((p) => p.projectId === projectId)
  const windows: NonNullable<UsageFilters['window']>[] = ['1d', '7d', '30d', 'all']

  return (
    <div className="dash-view">
      <div className="dash usage-detail">
        <nav className="crumbs" aria-label={t('chrome.usage.breadcrumb')}>
          <button className="crumb" onClick={openDashboard}>
            {t('chrome.palette.insights')}
          </button>
          <svg className="crumb-sep" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24">
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span className="crumb-cur">{project?.projectName ?? '…'}</span>
        </nav>

        <div className="dash-head">
          <div>
            <h1>{project?.projectName ?? t('chrome.profile.usage')}</h1>
            <p className="dash-lead">
              {withNodes(t('chrome.usage.lead', { every: NODE[0] }), <b>{t('chrome.usage.every')}</b>)}
              {stats?.caps.compactions !== false && t('chrome.usage.leadCompaction')}
            </p>
          </div>
          <span className="dash-gen" data-tip={t('chrome.usage.recomputed')}>
            <span className="gen-dot" />
            {t(loading ? 'chrome.usage.updating' : 'chrome.usage.updated')}
          </span>
        </div>

        <div className="dash-filters">
          <FilterMenu
            title={t('chrome.usage.byTurnDate')}
            icon={
              <svg fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            }
            current={WINDOW_LABEL[filters.window ?? 'all']}
            heading={t('chrome.usage.timeWindow')}
            headingSub={t('chrome.usage.byTurnDateLower')}
            options={windows.map((k) => ({
              key: k,
              label: WINDOW_LABEL[k],
              active: (filters.window ?? 'all') === k
            }))}
            onPick={(k) => void load({ window: k as UsageFilters['window'] })}
          />
          <div className="spacer" />
          {project && (
            <span className="df-pop">
              {t('chrome.search.nSessions', { n: project.sessions })}
              <FactDot />
              {tokensLabel(t, project.tokens, formatTokens)}
            </span>
          )}
        </div>

        {stats && project ? (
          <ProjectUsage project={project} caps={stats.caps} />
        ) : (
          <p className="dash-empty">
            {t(loading ? 'chrome.usage.computing' : 'chrome.usage.empty')}
          </p>
        )}
      </div>
    </div>
  )
}
