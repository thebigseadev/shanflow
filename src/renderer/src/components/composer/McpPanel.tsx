// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { McpServerView } from '@shared/protocol'
import type { PluginsTarget } from '../../store/slices/plugins'
import { PluginSource } from '../plugins/PluginSource'
import { FactDot } from '../lib/FactDot'
import { isOwn, pluginOf, rowPlugin } from '../mcp/McpServerState'
import { managedBy } from '../mcp/mcp-list-copy'
import type { McpHealth, SessionMcp, SessionServer } from './useSessionMcp'
import { CapCard, CapFoot, CapRow, CapSearch, FIRST_TURN_NOTE, matches, useCapCard, type CapDetail } from './CapList'
import { getT, useT } from '../../i18n'
import { withText } from '../../i18n/lazy'

const HEALTH_TIP: Record<McpHealth, string> = withText(
  {},
  {
    ok: 'composer.mcp.tip.ok',
    fail: 'composer.mcp.tip.fail',
    auth: 'composer.mcp.tip.auth',
    pending: 'composer.mcp.tip.pending',
    next: 'composer.mcp.tip.next',
    checking: 'composer.mcp.tip.checking'
  }
)

export const HEALTH_LINE: Record<McpHealth, string> = withText(
  {},
  {
    ok: 'composer.mcp.line.ok',
    fail: 'composer.mcp.line.fail',
    auth: 'composer.mcp.line.auth',
    pending: 'composer.mcp.line.pending',
    next: 'composer.mcp.line.next',
    checking: 'composer.mcp.line.checking'
  }
)

export function McpCount({ mcp }: { mcp: Pick<SessionMcp, 'on' | 'failed'> }) {
  const t = useT()
  return (
    <>
      {t('composer.add.on', { count: mcp.on })}
      {mcp.failed > 0 && (
        <>
          <FactDot />
          <span className="bad">{t('composer.mcp.failedCount', { count: mcp.failed })}</span>
        </>
      )}
    </>
  )
}

const TOOLS_SHOWN = 6

export function toolsGloss(names: string[] | undefined): string | undefined {
  if (!names?.length) return undefined
  const more = names.length - TOOLS_SHOWN
  const first = names.slice(0, TOOLS_SHOWN).join(', ')
  const list = more > 0 ? getT()('composer.mcp.toolsMore', { list: first, more }) : first
  return getT()('composer.mcp.tools', { count: names.length, list })
}

const NOT_APPROVED = {
  pending: withText(
    { mark: 'wait' },
    { word: 'composer.mcp.pending.word', title: 'composer.mcp.pending.title', line: 'composer.mcp.pending.line' }
  ),
  rejected: withText(
    { mark: 'rej' },
    { word: 'composer.mcp.rejected.word', title: 'composer.mcp.rejected.title', line: 'composer.mcp.rejected.line' }
  )
}
type NotApproved = (typeof NOT_APPROVED)[keyof typeof NOT_APPROVED]

function notApproved(s: McpServerView): NotApproved | undefined {
  return s.state === 'pending-approval' ? NOT_APPROVED.pending : s.state === 'rejected' ? NOT_APPROVED.rejected : undefined
}

export function detailOf(s: SessionServer, mcp: SessionMcp, onPlugin: (target: PluginsTarget) => void): CapDetail {
  const health = mcp.health(s)
  const reason = health === 'fail' ? mcp.reason(s) : undefined
  const plugin = rowPlugin(s)
  const t = getT()
  const live = !health ? t('composer.mcp.off') : reason ? t('composer.mcp.failedReason', { reason }) : HEALTH_LINE[health]
  return {
    name: pluginOf(s).name,
    kind: 'MCP server',
    desc: s.description ?? toolsGloss(mcp.tools(s)),
    status: {
      line: notApproved(s)?.line ?? (s.disabledBy === 'project' ? t('composer.mcp.offInProject') : live),
      fail: health === 'fail' || health === 'auth'
    },
    src: plugin ? <PluginSource engine="claude" focus={plugin} onOpen={onPlugin} /> : managedBy(s, 'claude', 'claude.ai')
  }
}

export function Health({ health }: { health: McpHealth | undefined }) {
  const t = useT()
  return (
    <>
      {health === 'fail' && <span className="st-word">{t('composer.mcp.word.failed')}</span>}
      {health === 'auth' && <span className="st-word">{t('composer.mcp.word.auth')}</span>}
      {health === 'next' && <span className="st-word next">{t('composer.mcp.word.next')}</span>}
      <span className="st" data-st={health} data-tip={health && HEALTH_TIP[health]} />
    </>
  )
}

type Peek = (row: HTMLElement) => void

function ServerRow({ s, mcp, onPeek }: { s: SessionServer; mcp: SessionMcp; onPeek: Peek }) {
  const t = useT()
  if (s.disabledBy === 'project')
    return (
      <CapRow on={false} disabled name={pluginOf(s).name} prov={t('composer.mcp.offInProjectTag')} onPeek={onPeek}>
        <Health health={undefined} />
      </CapRow>
    )
  const on = !mcp.off.has(s.name)
  return (
    <CapRow
      on={on}
      name={pluginOf(s).name}
      prov={s.source === 'plugin' ? t('composer.cap.prov.plugin') : s.source === 'project' ? t('composer.cap.prov.project') : undefined}
      onToggle={() => mcp.toggle(s.name)}
      onPeek={onPeek}
    >
      {on && isOwn(s) && !mcp.atStart && (
        <button
          type="button"
          className="cap-test"
          aria-label={t('composer.mcp.testLabel', { name: s.name })}
          disabled={mcp.testing === s.name}
          onClick={() => mcp.testConnection(s)}
        >
          {t(mcp.testing === s.name ? 'composer.mcp.testing' : 'composer.mcp.test')}
        </button>
      )}
      {}
      {!mcp.atStart && <Health health={mcp.health(s)} />}
    </CapRow>
  )
}

function NotApprovedRow({ name, na, onPeek, onOpen }: { name: string; na: NotApproved; onPeek: Peek; onOpen: () => void }) {
  return (
    <div className="cap-row na" onMouseEnter={(e) => onPeek(e.currentTarget)}>
      <button
        type="button"
        className="cap-hit"
        data-tip={na.title}
        onClick={onOpen}
        onFocus={(e) => onPeek(e.currentTarget.parentElement!)}
      >
        <span className={`cap-mk ${na.mark}`} aria-hidden="true" />
        <b>{name}</b>
        <span className="prov">{na.word}</span>
        <span className="cap-go" aria-hidden="true">
          ↗
        </span>
      </button>
    </div>
  )
}

export function McpPanel({ mcp, onManage, onPlugin }: { mcp: SessionMcp; onManage: (focus?: string) => void; onPlugin(target: PluginsTarget): void }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const card = useCapCard()
  const { peek, show, hide } = card
  const shown = mcp.servers.filter((s) => matches(query, s.name))
  const held = shown.flatMap((s) => {
    const na = notApproved(s)
    return na ? [{ name: s.name, na }] : []
  })
  const rows = shown.filter((s) => !notApproved(s))
  const peekedServer = mcp.servers.find((s) => s.name === peek?.key)
  const peeked = peekedServer && detailOf(peekedServer, mcp, onPlugin)
  const listed = rows.filter((s) => s.disabledBy !== 'project').map((s) => s.name)
  const enable = listed.some((n) => mcp.off.has(n))
  return (
    <div className="pill-dropdown add-panel cmenu-mcp" role="group" aria-label={t('composer.mcp.title')}>
      <div className="cap-head">
        <span className="cap-title">{t('composer.mcp.title')}</span>
        <span className="cap-cnt">
          <McpCount mcp={mcp} />
        </span>
        {listed.length > 0 && (
          <button
            type="button"
            className="cap-all"
            onClick={() => mcp.setMany(listed, enable)}
          >
            {t(enable ? 'composer.mcp.enableAll' : 'composer.mcp.disableAll')}
          </button>
        )}
      </div>
      <CapSearch value={query} placeholder={t('composer.mcp.filter')} label={t('composer.mcp.filterLabel')} onChange={setQuery} />
      <div className="cap-list" onMouseLeave={hide}>
        {rows.map((s) => (
          <ServerRow key={s.name} s={s} mcp={mcp} onPeek={show(s.name)} />
        ))}
        {held.length > 0 && <div className="cap-sub">{t('composer.mcp.notApproved')}</div>}
        {held.map(({ name, na }) => (
          <NotApprovedRow key={name} name={name} na={na} onPeek={show(name)} onOpen={() => onManage(name)} />
        ))}
        {shown.length === 0 && <div className="cap-empty">{t(mcp.servers.length ? 'composer.mcp.noMatch' : 'composer.mcp.none')}</div>}
      </div>
      <CapFoot link={t('composer.mcp.all')} onLink={() => onManage()} {...(mcp.atStart ? { note: FIRST_TURN_NOTE } : {})} />
      {peek && peeked && <CapCard detail={peeked} top={peek.top} card={card} />}
    </div>
  )
}
