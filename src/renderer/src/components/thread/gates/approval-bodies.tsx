// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import type { DangerKind, PermissionDecision, PermissionRequest } from '@shared/protocol'
import { langFromExt } from '@shared/file-lang'
import { Diff } from '../../diff/Diff'
import { PathRow } from '../actions/ActionBody'
import { Delta } from '../actions/StatusMarks'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import {
  commandText,
  confirmPhrase,
  cwdMeta,
  dangerText,
  grantsNetwork,
  keyTip
} from './approval-copy'
import { editDelta } from './edit-delta'
import { siteParts } from './site-copy'
import { cardChoice } from './card-keys'
import { Button } from '../../controls'

const WELL_LINES = 12
const WELL_CHARS = 1200

function ClampedWell({ text }: { text: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const lines = text.split('\n')
  const head = lines.slice(0, WELL_LINES).join('\n').slice(0, WELL_CHARS)
  const long = head.length < text.length
  return (
    <div className="dc-well perm-cmd">
      {long && !open ? head : text}
      {long && (
        <button type="button" className="well-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('common.showLess') : t('thread.approval.showAll', { count: lines.length })}
        </button>
      )}
    </div>
  )
}

function CommandBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  return (
    <>
      <ClampedWell text={commandText(request.detail)} />
      {request.cwd && <div className="dc-note perm-meta">{cwdMeta(request.cwd)}</div>}
      {request.stdin && <div className="dc-note perm-meta">{t('thread.approval.stdinNote')}</div>}
    </>
  )
}

function NetworkBody({ request }: { request: PermissionRequest }) {
  const { network } = request
  return <div className="dc-well perm-cmd">{network ? `${network.protocol}://${network.host}` : request.detail}</div>
}

export function SiteWell({ url }: { url: string }) {
  const { site, page } = siteParts(url)
  return (
    <div className="dc-well site-well" data-tip={url}>
      <span className="s">{site}</span>
      {page && <span className="p">{page}</span>}
    </div>
  )
}

function SiteBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  return (
    <>
      <SiteWell url={request.detail} />
      {request.movesMoney && <WarningNote>{t('thread.approval.movesMoney')}</WarningNote>}
    </>
  )
}

function DetailBody({ request }: { request: PermissionRequest }) {
  return <ClampedWell text={request.detail} />
}

function FileChangeBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  return (
    <div className="perm-files">
      {(request.files ?? []).map((f) => (
        <div key={f.path} className="perm-file">
          <PathRow path={f.path} />
          {f.changeType === 'R' && <div className="dc-note perm-meta">{request.detail}</div>}
          {f.hunks.length > 0 && (
            <div className="act-box">
              <Diff hunks={f.hunks} lang={langFromExt(f.path)} signs />
            </div>
          )}
        </div>
      ))}
      {request.grantRoot && (
        <div className="dc-note perm-meta">{t('thread.approval.grantRoot', { root: request.grantRoot })}</div>
      )}
    </div>
  )
}

function AccessLine({ label, paths }: { label: string; paths: string[] | undefined }) {
  const t = useT()
  if (!paths?.length) return null
  return (
    <div className="dc-note perm-meta">
      {richT(t, 'thread.approval.access.line', { label: <b>{t('thread.approval.access.label', { label })}</b> }, { paths: paths.join(', ') })}
    </div>
  )
}

function PermissionsBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  const access = request.access ?? {}
  const network = t(grantsNetwork(request) ? 'thread.approval.network.anyHost' : 'thread.approval.network.notGranted')
  return (
    <div className="perm-access">
      <AccessLine label={t('thread.approval.access.read')} paths={access.read} />
      <AccessLine label={t('thread.approval.access.write')} paths={access.write} />
      <AccessLine label={t('thread.approval.access.none')} paths={access.deny} />
      {access.network && <AccessLine label={t('thread.approval.access.network')} paths={[network]} />}
    </div>
  )
}

function McpBody({ request }: { request: PermissionRequest }) {
  return (
    <>
      <div className="dc-quote perm-msg">{request.detail}</div>
      {request.mcp?.params?.map((p) => (
        <div key={p.name} className="dc-note perm-meta perm-param" data-tip={p.value}>
          {p.name}: {p.value}
        </div>
      ))}
    </>
  )
}

function InsteadOf({ label }: { label: string }) {
  const t = useT()
  return label ? <div className="dc-note">{t('thread.approval.insteadOf', { name: label })}</div> : null
}

export function ApprovalBody({ request }: { request: PermissionRequest }) {
  switch (request.approvalKind) {
    case 'network':
      return <NetworkBody request={request} />
    case 'fileChange':
      return <FileChangeBody request={request} />
    case 'permissions':
      return <PermissionsBody request={request} />
    case 'mcpTool':
      return <McpBody request={request} />
    case 'browserSite':
      return <SiteBody request={request} />
    case 'browserUpload':
    case 'terminal':
      return <DetailBody request={request} />
    case 'browserProfile':
      return <InsteadOf label={request.detail} />
    case 'browserScript':
      return <ClampedWell text={request.detail} />
    default:
      return <CommandBody request={request} />
  }
}

function WarningNote({ children }: { children: ReactNode }) {
  return (
    <div className="dc-note danger">
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M8 1.6L1 14h14L8 1.6zM8 6.4v3.1M8 11.6v.1" />
      </svg>
      {children}
    </div>
  )
}

export function DangerLine({ danger }: { danger: DangerKind | undefined }) {
  if (danger === undefined) return null
  if (danger === 'egress') return <div className="dc-note">{dangerText(danger)}</div>
  return <WarningNote>{dangerText(danger)}</WarningNote>
}

export function DangerActs({ danger, onAnswer }: { danger: DangerKind; onAnswer: (d: PermissionDecision) => void }) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const phrase = confirmPhrase(danger)
  return (
    <div className="dc-acts perm-act">
      {phrase && (
        <input
          className="dc-in"
          placeholder={t('thread.approval.typeToAllow', { phrase })}
          aria-label={t('thread.approval.typeToAllowCommand', { phrase })}
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      )}
      <Button
        disabled={typed.trim() !== phrase}
        {...keyTip(1, t('thread.approval.allowOnce'))}
        {...cardChoice(1)}
        onClick={() => onAnswer('allow-once')}
      >
        {t('thread.approval.allowOnce')}
      </Button>
      <Button
        variant="default"
        {...keyTip(2, t('common.deny'))}
        {...cardChoice(2, 'safe')}
        onClick={() => onAnswer('deny')}
      >
        {t('common.deny')}
      </Button>
    </div>
  )
}

export function PermAside({ request }: { request: PermissionRequest }) {
  const t = useT()
  const delta = editDelta(request)
  return (
    <>
      {delta && <Delta additions={delta.additions} deletions={delta.deletions} className="aside" />}
      {request.browserProfile && <span className="aside">{request.browserProfile}</span>}
      {request.agentId && <span className="aside perm-subagent">{t('thread.subagent')}</span>}
    </>
  )
}
