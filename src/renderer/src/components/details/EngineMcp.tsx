// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerState } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import { useStore } from '../../store'
import { CapCard } from '../composer/CapList'
import { RosterMcpPanel, rosterDetailOf } from '../composer/RosterMcpPanel'
import type { RosterMcp } from '../composer/useRosterMcp'
import { STATE_TEXT, neverReported } from '../mcp/mcp-list-copy'
import type { RowSignIns } from '../mcp/useRowSignIns'
import { withSignIn } from './mcp-sign-in-row'
import { AgySignInButton, signsInThroughAgy } from '../mcp/AgySignInButton'
import { getT } from '../../i18n'
import type { McpRow, RowHealth } from './DetailsLists'

const HEALTH: Partial<Record<McpServerState, RowHealth>> = { connected: 'ok', failed: 'fail', 'needs-auth': 'auth', unknown: 'unknown' }

export function engineRows(mcp: RosterMcp, signIns: RowSignIns): McpRow[] {
  const { roster } = mcp
  if (!roster) return []
  const t = getT()
  return mcp.servers.filter((s) => mcp.isOn(s)).map((s) => {
    const state = mcp.stateOf(s)
    const tip =
      state === 'failed' && s.error
        ? t('chrome.details.failedWhy', { why: s.error })
        : state === 'unknown'
          ? t('chrome.details.unknownWhy', { engine: ENGINE_NAME[roster.engine] })
          : STATE_TEXT[state]
    const status = neverReported(roster.engine, state) ? {} : { health: HEALTH[state] ?? 'checking', tip }
    const row = withSignIn({ name: s.name, label: s.name, ...status }, s, signIns, roster.capabilities.connectorKind)
    return signsInThroughAgy(roster.engine, s) ? { ...row, line2: <AgySignInButton onSignIn={signIns.inAgy} /> } : row
  })
}

export function EngineMcpPop({ mcp, sessionId, close }: { mcp: RosterMcp; sessionId: string; close: () => void }) {
  const openMcp = useStore((s) => s.openMcp)
  const openPlugins = useStore((s) => s.openPlugins)
  return (
    <RosterMcpPanel
      mcp={mcp}
      onManage={(focus) => {
        close()
        openMcp({ mode: 'roster', sessionId, ...(focus ? { focus } : {}) })
      }}
      onPlugin={(target) => {
        close()
        openPlugins(target)
      }}
    />
  )
}

export function EngineCardPop({ mcp, name }: { mcp: RosterMcp; name: string }) {
  const row = mcp.servers.find((x) => x.name === name)
  return row && mcp.roster ? (
    <div className="add-panel">
      <CapCard detail={rosterDetailOf(row, mcp.roster, mcp)} top={0} />
    </div>
  ) : null
}
