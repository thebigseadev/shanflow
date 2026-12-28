// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { AgentEngine, McpConfigScope, McpServerConfig } from '@shared/protocol'
import { getT, useT } from '../../i18n'
import { IconButton } from '../controls'
import { useEscape } from '../lib/overlay/escape'
import { trace } from '../lib/trace'
import { McpCatalog, type McpCatalogHandle } from './McpCatalog'
import { McpServerForm, type McpServerFormHandle } from './McpServerForm'
import { seedFromEntry, type FormSeed } from './mcp-form-config'

const api = window.api
const log = trace('mcp')

export type McpView = { mode: 'list' } | { mode: 'catalog' } | { mode: 'form'; seed: FormSeed; ret: 'list' | 'catalog'; label: string }

function title(view: Exclude<McpView, { mode: 'list' }>): string {
  const t = getT()
  if (view.mode === 'catalog') return t('chrome.mcp.discover')
  if (view.ret === 'catalog') return t('chrome.mcp.install', { name: view.label })
  return view.seed.editing ? t('chrome.mcp.edit', { name: view.seed.editing }) : t('chrome.mcp.addServer')
}

export function McpEditor({
  active,
  projectId,
  engine = 'claude',
  scope,
  view,
  installed,
  onView,
  onChanged
}: {
  active: boolean
  projectId: string
  engine?: AgentEngine
  scope: McpConfigScope
  view: Exclude<McpView, { mode: 'list' }>
  installed: Set<string>
  onView: (view: McpView) => void
  onChanged: (name?: string) => void
}) {
  const t = useT()
  const [flash, setFlash] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const acked = useRef<Set<string>>(new Set())
  const catalogRef = useRef<McpCatalogHandle>(null)
  const formRef = useRef<McpServerFormHandle>(null)
  const back = (): void => onView(view.mode === 'form' && view.ret === 'catalog' ? { mode: 'catalog' } : { mode: 'list' })
  const installedMsg = (label: string): void => setFlash(t('chrome.mcp.installed', { label }))

  useEscape(active, () => {
    if (catalogRef.current?.handleEscape() || formRef.current?.handleEscape()) return
    back()
  }, true)

  const save = async (name: string, config: McpServerConfig, scope: McpConfigScope): Promise<void> => {
    if (view.mode !== 'form') return
    const before = view.seed.editing ? { name: view.seed.editing, scope: view.seed.scope } : null
    log('save', { name, editing: before?.name ?? null, scope, engine, transport: config.type, via: view.ret === 'catalog' ? 'catalog' : 'form' })
    if (engine === 'claude') await api.saveMcpServer(projectId, { scope, name, config, ...(before ? { before } : {}) })
    else await api.saveEngineMcpServer(engine, name, config, before?.name)
    onChanged(name)
    if (view.ret === 'catalog') installedMsg(view.label)
    back()
  }

  const remove = async (): Promise<void> => {
    if (view.mode !== 'form' || !view.seed.editing) return
    log('remove', { name: view.seed.editing, scope: view.seed.scope, engine, via: 'form' })
    if (engine === 'claude') await api.removeMcpServer(projectId, view.seed.scope, view.seed.editing)
    else await api.removeEngineMcpServer(engine, view.seed.editing)
    onChanged()
    onView({ mode: 'list' })
  }

  return (
    <div className="sx-view">
      <div className="sx-view-h">
        <IconButton variant="ghost" small label={t('common.back')} onClick={back}>
          <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </IconButton>
        <b>{title(view)}</b>
      </div>
      {flash && (
        <p className="sx-note" role="status" aria-live="polite">
          {flash}
        </p>
      )}
      {view.mode === 'catalog' ? (
        <McpCatalog
          ref={catalogRef}
          projectId={projectId}
          engine={engine}
          scope={scope}
          installedNames={installed}
          acked={acked}
          search={search}
          onSearch={setSearch}
          onKeyedInstall={(e) => onView({ mode: 'form', seed: seedFromEntry(e, scope), ret: 'catalog', label: e.name })}
          onInstalled={(label, id) => {
            onChanged(id)
            installedMsg(label)
          }}
          onInstallFailed={(label) => setFlash(t('chrome.mcp.installFailed', { label }))}
        />
      ) : (
        <McpServerForm
          ref={formRef}
          key={`${view.seed.editing ?? ''}:${view.label}`}
          initial={view.seed}
          engine={engine}
          submitLabel={view.ret === 'catalog' ? t('chrome.mcp.installServer') : view.seed.editing ? t('common.save') : t('chrome.mcp.addServerBtn')}
          onSave={save}
          onRemove={view.seed.editing ? remove : undefined}
          onCancel={back}
        />
      )}
    </div>
  )
}
