// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComponentType, ReactNode } from 'react'
import type { DangerKind, FileChange, PermissionRequest } from '@shared/protocol'
import { callValues, FILES_WITH_CHANGES, withCodes } from '@shared/card-values'
import { langFromExt } from '@shared/file-lang'
import { Diff } from '../../diff/Diff'
import { PathRow } from '../actions/ActionBody'
import { Delta } from '../actions/StatusMarks'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { isCommand } from './allow-choices'
import { commandText, cwdMeta, dangerText, deletesOnlySome, grantsNetwork, terminalTool, writerNote } from './approval-copy'
import { CommandText, PlainText, ScriptText, type CardText } from './CardCode'
import { ClampedWell, ValuesWell } from './CardWells'
import { editDelta } from './edit-delta'
import { Codes, HiddenNote, WarnMark } from './HiddenCodes'
import { siteParts } from './site-copy'

export const listsInput = ({ approvalKind, toolName, detail }: PermissionRequest): boolean =>
  approvalKind === undefined && (toolName.startsWith('mcp__') || detail.startsWith('{"'))

const watchesCommand = ({ approvalKind, toolName, detail }: PermissionRequest): boolean =>
  approvalKind === undefined && toolName === 'Monitor' && detail.startsWith('$ ')

function textIn(request: PermissionRequest): ComponentType<CardText> {
  if (request.approvalKind === 'browserScript') return ScriptText
  const inTerminal = request.approvalKind === 'terminal' && terminalTool(request) === 'run_in_terminal'
  return inTerminal || isCommand(request) || watchesCommand(request) ? CommandText : PlainText
}

function CommandBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  if (listsInput(request)) return <ValuesWell values={callValues(request.input)} />
  return (
    <>
      <ClampedWell text={commandText(request.detail)} as={textIn(request)} />
      {request.cwd && (
        <div className="dc-note perm-meta">
          <Codes text={cwdMeta(request.cwd)} />
        </div>
      )}
      {request.outsideSandbox && <div className="dc-note perm-meta">{t('thread.approval.outsideSandboxNote')}</div>}
      {request.stdin && <div className="dc-note perm-meta">{t('thread.approval.stdinNote')}</div>}
    </>
  )
}

function NetworkBody({ request }: { request: PermissionRequest }) {
  const { network } = request
  return <ClampedWell text={network ? `${network.protocol}://${network.host}` : request.detail} />
}

export function SiteWell({ url }: { url: string }) {
  const { site, page } = siteParts(url)
  return (
    <div className="dc-well site-well" data-tip={withCodes(url)}>
      <span className="s">
        <Codes text={site} />
      </span>
      {page && (
        <span className="p">
          <Codes text={page} />
        </span>
      )}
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
  return <ClampedWell text={request.detail} as={textIn(request)} />
}

function SubAgentBody({ request }: { request: PermissionRequest }) {
  return (
    <>
      <div className="dc-quote perm-msg">
        <Codes text={request.detail} />
      </div>
      <div className="dc-note">{writerNote(request)}</div>
    </>
  )
}

const linesLeftOut = ({ additions, deletions, hunks }: FileChange): number =>
  additions + deletions - hunks.filter((h) => h.type === 'add' || h.type === 'del').length

function FileChangeBody({ request }: { request: PermissionRequest }) {
  const t = useT()
  const files = request.files ?? []
  const rest = files.slice(FILES_WITH_CHANGES)
  const marksDeletes = deletesOnlySome(request)
  const isMarked = (f: FileChange): boolean => marksDeletes && f.changeType === 'D'
  return (
    <div className="perm-files">
      {files.slice(0, FILES_WITH_CHANGES).map((f) => (
        <div key={f.path} className="perm-file">
          <PathRow path={f.path} shown={<Codes text={f.path} />} />
          {f.changeType === 'R' && (
            <div className="dc-note perm-meta">
              <Codes text={request.detail} />
            </div>
          )}
          {isMarked(f) && <div className="dc-note perm-meta">{t('thread.approval.willBeDeleted')}</div>}
          {f.hunks.length > 0 && (
            <div className="act-box">
              <Diff hunks={f.hunks} lang={langFromExt(f.path)} signs codes={Codes} />
            </div>
          )}
          {linesLeftOut(f) > 0 && <div className="dc-note">{t('thread.approval.linesNotShown', { count: linesLeftOut(f) })}</div>}
        </div>
      ))}
      {rest.length > 0 && (
        <>
          <div className="dc-note">{t('thread.approval.changesNotShown')}</div>
          <ClampedWell text={rest.map((f) => (isMarked(f) ? `${f.path} · ${t('thread.approval.willBeDeleted')}` : f.path)).join('\n')} />
        </>
      )}
      {request.grantRoot && (
        <div className="dc-note perm-meta">
          <Codes text={t('thread.approval.grantRoot', { root: request.grantRoot })} />
        </div>
      )}
    </div>
  )
}

function AccessLine({ label, paths }: { label: string; paths: string[] | undefined }) {
  const t = useT()
  if (!paths?.length) return null
  return (
    <div className="dc-note perm-meta">
      {richT(t, 'thread.approval.access.line', {
        label: <b>{t('thread.approval.access.label', { label })}</b>,
        paths: <Codes text={paths.join(', ')} />
      })}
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
      <div className="dc-quote perm-msg">
        <Codes text={request.detail} />
      </div>
      <ValuesWell values={request.mcp?.params ?? []} />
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
    case 'browserScript':
    case 'browserUpload':
    case 'terminal':
      return <DetailBody request={request} />
    case 'subAgent':
      return <SubAgentBody request={request} />
    case 'browserProfile':
      return <InsteadOf label={request.detail} />
    default:
      return <CommandBody request={request} />
  }
}

function WarningNote({ children }: { children: ReactNode }) {
  return (
    <div className="dc-note danger">
      <WarnMark />
      {children}
    </div>
  )
}

export function CodesLine({ request }: { request: PermissionRequest }) {
  const { input, summary, detail, ...rest } = request
  const shown = rest.approvalKind === 'browserSite' ? siteParts(detail) : detail
  return <HiddenNote of={[rest, shown, rest.approvalKind && summary, listsInput(request) && callValues(input)]} />
}

export function DangerLine({ danger }: { danger: DangerKind | undefined }) {
  if (danger === undefined) return null
  if (danger === 'egress') return <div className="dc-note">{dangerText(danger)}</div>
  return <WarningNote>{dangerText(danger)}</WarningNote>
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
