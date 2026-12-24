// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import type { McpRoster, McpServerState, McpServerView } from '@shared/protocol'
import {
  BROWSE_CHATGPT_APPS,
  CONNECTORS,
  PROJECT_FILE,
  PROJECT_FILE_BLOCKED,
  SIGN_IN,
  STATE_TEXT,
  USER_FILE,
  connectorsActHere,
  everywhereReach,
  neverReported
} from '../mcp/mcp-list-copy'
import { signsInHere } from '../mcp/McpServerState'
import type { PluginsTarget } from '../../store/slices/plugins'
import { PluginSource } from '../plugins/PluginSource'
import { CapCard, CapFoot, CapRow, CapSearch, matches, useCapCard, type CapDetail } from './CapList'
import { HEALTH_LINE, Health, McpCount, toolsGloss } from './McpPanel'
import { signInReason } from '../mcp/sign-in-reason'
import type { RosterMcp } from './useRosterMcp'
import type { McpHealth } from './useSessionMcp'
import { getT, useT } from '../../i18n'

const HEALTH: Partial<Record<McpServerState, McpHealth>> = {
  connected: 'ok',
  failed: 'fail',
  'needs-auth': 'auth',
  starting: 'checking'
}

function lockOf(row: McpServerView, roster: McpRoster): { tag?: string; why?: string | undefined } {
  const t = getT()
  if (row.toggleable) return {}
  if (row.source === 'project')
    return { tag: t('composer.cap.prov.project'), why: PROJECT_FILE_BLOCKED[roster.engine] && t('composer.mcp.lock.project') }
  if (row.source === 'managed') return { tag: t('composer.cap.prov.organization'), why: t('composer.mcp.lock.org') }
  if (row.source === 'plugin') return { tag: t('composer.cap.prov.plugin'), why: t('composer.mcp.lock.plugin') }
  return {}
}

function srcOf(row: McpServerView, roster: McpRoster): string {
  const kind = roster.capabilities.connectorKind
  if (row.source === 'connector' && kind) return CONNECTORS[kind].owner
  if (row.source === 'project') return PROJECT_FILE[roster.engine]
  if (row.source === 'managed') return getT()('composer.mcp.src.org')
  return row.source === 'plugin' ? getT()('composer.mcp.src.plugin') : USER_FILE[roster.engine]
}

function statusOf(row: McpServerView, roster: McpRoster, mcp: RosterMcp): CapDetail['status'] {
  const state = mcp.stateOf(row)
  if (!mcp.isOn(row)) return { line: getT()('composer.mcp.off'), fail: false }
  if (mcp.atStart) return { line: HEALTH_LINE.pending, fail: false }
  if (neverReported(roster.engine, state)) return undefined
  const line = state === 'failed' && row.error ? `${STATE_TEXT.failed}: ${row.error}` : STATE_TEXT[state]
  return { line, fail: state === 'failed' || state === 'needs-auth' }
}

export function rosterDetailOf(row: McpServerView, roster: McpRoster, mcp: RosterMcp): CapDetail {
  const app = row.source === 'connector'
  return {
    name: row.name,
    kind: app ? 'ChatGPT app' : 'MCP server',
    desc: app || mcp.atStart ? undefined : toolsGloss(row.tools.map((t) => t.name)),
    status: statusOf(row, roster, mcp),
    src: srcOf(row, roster)
  }
}

function connectTip(connect: RosterMcp['connect'][string] | undefined): string {
  const t = getT()
  if (typeof connect !== 'object') return t('composer.mcp.opensBrowser')
  const error = signInReason(connect)
  return error ? t('composer.mcp.signInFailed', { error }) : t('settings.mcp.signin.didntFinish')
}

function RosterRow({ row, roster, mcp, onPeek }: { row: McpServerView; roster: McpRoster; mcp: RosterMcp; onPeek: (el: HTMLElement) => void }) {
  const on = mcp.isOn(row)
  const state = mcp.stateOf(row)
  const { tag, why } = lockOf(row, roster)
  const connect = mcp.connect[row.name]
  const t = useT()
  const signIn = on && !mcp.atStart && state === 'needs-auth' && signsInHere(row, roster.capabilities.connectorKind)
  return (
    <CapRow on={on} disabled={!row.toggleable} name={row.name} prov={tag} {...(why ? { provTitle: why } : {})} onToggle={() => mcp.toggle(row)} onPeek={onPeek}>
      {signIn && (
        <button
          type="button"
          className="cap-test"
          data-tip={connectTip(connect)}
          disabled={connect === 'connecting'}
          onClick={() => mcp.signIn(row)}
        >
          {connect === 'connecting' ? t('composer.mcp.connecting') : SIGN_IN[roster.engine]}
        </button>
      )}
      {mcp.unsaved === row.name && (
        <span className="st-word" role="alert">
          {t('composer.cap.notSaved')}
        </span>
      )}
      {!mcp.atStart && <Health health={on ? HEALTH[state] : undefined} />}
    </CapRow>
  )
}

function AppsGroup({ roster, apps, query, row }: { roster: McpRoster; apps: McpServerView[]; query: string; row: (r: McpServerView) => ReactNode }) {
  const kind = roster.capabilities.connectorKind
  const browse = connectorsActHere(kind) && !roster.connectors && !query
  if (!kind || (apps.length === 0 && !browse)) return null
  return (
    <>
      <div className="cap-sub">{CONNECTORS[kind].title}</div>
      {apps.map(row)}
      {browse && (
        <a className="cap-browse" href={BROWSE_CHATGPT_APPS.url} target="_blank" rel="noreferrer">
          {BROWSE_CHATGPT_APPS.label}
        </a>
      )}
    </>
  )
}

export function RosterMcpPanel({ mcp, onManage, onPlugin }: { mcp: RosterMcp; onManage: (focus?: string) => void; onPlugin(target: PluginsTarget): void }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const card = useCapCard()
  const { peek, show, hide } = card
  const { roster } = mcp
  const shown = mcp.servers.filter((s) => matches(query, s.name))
  const apps = shown.filter((s) => s.source === 'connector')
  const peeked = mcp.servers.find((s) => s.name === peek?.key)
  const reach = roster ? everywhereReach(roster) : undefined
  const row = (r: McpServerView) => roster && <RosterRow key={`${r.engineSource}:${r.name}`} row={r} roster={roster} mcp={mcp} onPeek={show(r.name)} />
  return (
    <div className="pill-dropdown add-panel cmenu-mcp" role="group" aria-label={t('composer.mcp.title')}>
      <div className="cap-head">
        <span className="cap-title">{t('composer.mcp.title')}</span>
        {roster && (
          <span className="cap-cnt">
            <McpCount mcp={mcp} />
          </span>
        )}
      </div>
      <CapSearch value={query} placeholder={t('composer.mcp.filter')} label={t('composer.mcp.filterLabel')} onChange={setQuery} />
      <div className="cap-list" onMouseLeave={hide}>
        {!roster && <div className="cap-empty">{t(mcp.readFailed ? 'composer.mcp.readFailed' : 'composer.mcp.reading')}</div>}
        {shown.filter((s) => s.source !== 'connector').map(row)}
        {roster && shown.length === 0 && (
          <div className="cap-empty">{t(mcp.servers.length ? 'composer.mcp.noMatch' : 'composer.mcp.none')}</div>
        )}
        {roster && <AppsGroup roster={roster} apps={apps} query={query} row={row} />}
      </div>
      <CapFoot
        link={t('composer.mcp.all')}
        onLink={() => onManage()}
        note={{ text: reach ? t('composer.skills.everyProject') : '' }}
      />
      {peek && peeked && roster && (
        <CapCard
          detail={{
            ...rosterDetailOf(peeked, roster, mcp),
            ...(peeked.plugin ? { src: <PluginSource engine={roster.engine} focus={peeked.plugin} onOpen={onPlugin} /> } : {})
          }}
          top={peek.top}
          card={card}
        />
      )}
    </div>
  )
}
