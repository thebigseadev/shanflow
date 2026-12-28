// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { McpRoster, McpServerView, McpSource } from '@shared/protocol'
import { useT, type T } from '../../i18n'
import { useStore } from '../../store'
import { ExtEmpty, ExtGroup, FromPlugins } from '../settings/ext/ExtParts'
import { McpItem, type McpItemMode } from './McpItem'
import { USER_FILE } from './mcp-list-copy'
import { isOn, isOwn, rowPlugin, runsText } from './McpServerState'
import type { McpRosterState } from './useMcpRoster'

export type McpScope = 'app' | 'project'


export function mcpSources(engine: McpRoster['engine'], scope: McpScope): McpSource[] {
  if (engine !== 'claude') return ['user', 'project', 'managed', 'plugin']
  return scope === 'app' ? ['user', 'managed', 'plugin'] : ['project', 'local', 'user', 'managed', 'plugin']
}

export const mcpRows = (read: McpRoster, scope: McpScope): McpServerView[] =>
  read.servers.filter((s) => mcpSources(read.engine, scope).includes(s.source))

function modeOf(row: McpServerView, read: McpRoster, scope: McpScope): McpItemMode {
  if (read.engine === 'antigravity') return { health: false, switches: false, own: true, pluginLine: false }
  if (read.engine !== 'claude') return { health: false, switches: true, own: row.editable, pluginLine: false }
  const own = isOwn(row)
  return { health: true, switches: own && scope === 'project', own, pluginLine: scope === 'project' }
}

const matches = (row: McpServerView, q: string): boolean =>
  !q || `${row.name} ${runsText(row) ?? ''} ${rowPlugin(row) ?? ''}`.toLowerCase().includes(q)

function heading(t: T, source: McpSource, engine: McpRoster['engine']): { heading: ReactNode; right?: ReactNode } {
  if (source === 'user') return { heading: <b data-tip={USER_FILE[engine]}>{t('settings.mcp.group.user')}</b> }
  if (source === 'local') return { heading: <b data-tip={t('settings.mcp.group.localGloss')}>{t('settings.mcp.group.local')}</b> }
  if (source === 'managed') return { heading: <b data-tip={t('settings.mcp.readOnlyManaged')}>{t('settings.ext.group.managed')}</b> }
  const file = engine === 'claude' ? '.mcp.json' : '.codex/config.toml'
  return { heading: <b data-tip={file}>{t('settings.skills.scope.repo')}</b>, right: t('settings.ext.mcp.sharedRepo') }
}

export function McpList({
  read,
  roster,
  scope,
  filter,
  onEdit
}: {
  read: McpRoster
  roster: McpRosterState
  scope: McpScope
  filter: string
  onEdit: (row: McpServerView) => void
}) {
  const t = useT()
  const openPlugins = useStore((s) => s.openPlugins)
  const q = filter.trim().toLowerCase()
  const rows = mcpRows(read, scope).filter((r) => matches(r, q))
  if (!rows.length) return <ExtEmpty title={q ? t('settings.mcp.cat.noMatch') : t('settings.controls.empty')} />

  const box = (key: string, list: McpServerView[], head: { heading: ReactNode; right?: ReactNode }) => {
    const switched = list.filter((r) => modeOf(r, read, scope).switches && r.toggleable)
    const on = switched.filter((r) => isOn(r, roster.rowLocal(r))).length
    const count = switched.length ? t('settings.ext.mcp.ofOn', { on, all: switched.length }) : list.length
    return (
      <ExtGroup key={key} heading={head.heading} right={head.right} count={count}>
        {list.map((row) => (
          <McpItem key={`${row.engineSource}:${row.name}`} row={row} read={read} roster={roster} mode={modeOf(row, read, scope)} onEdit={onEdit} />
        ))}
      </ExtGroup>
    )
  }

  const plugins = [...new Set(rows.filter((r) => r.source === 'plugin').map((r) => rowPlugin(r) ?? ''))]
  return (
    <>
      {mcpSources(read.engine, scope)
        .filter((s) => s !== 'plugin')
        .map((source) => {
          const list = rows.filter((r) => r.source === source)
          return list.length ? box(source, list, heading(t, source, read.engine)) : null
        })}
      {plugins.length > 0 && (
        <FromPlugins>
          {plugins.map((plugin) =>
            box(
              `plugin:${plugin}`,
              rows.filter((r) => r.source === 'plugin' && (rowPlugin(r) ?? '') === plugin),
              {
                heading: (
                  <a
                    href="#"
                    data-tip={t('settings.plugins.openInPlugins')}
                    onClick={(e) => {
                      e.preventDefault()
                      openPlugins({ engine: read.engine, focus: plugin })
                    }}
                  >
                    {plugin.split('@')[0] || t('settings.mcp.group.plugin')}
                  </a>
                )
              }
            )
          )}
        </FromPlugins>
      )}
    </>
  )
}
