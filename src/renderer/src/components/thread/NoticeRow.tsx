// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { AgentEngine, AuthReason, FailureKind, IgnoredSetting } from '@shared/protocol'
import { FOLDER_GONE } from '@shared/folder-gone'
import { CODEX_BUSY_ELSEWHERE_MESSAGE, CODEX_TOO_LARGE_MESSAGE, codexSignInLine } from '@shared/codex'
import type { MessageKey } from '@shared/i18n'
import { ANTHROPIC_KEY_OVERRIDDEN, ANTHROPIC_UNREACHABLE } from '@shared/sign-in-title'
import { useStore, type ThreadItem, type ThreadNotice } from '../../store'
import { signInCardKind } from '../../store/sign-in-state'
import { OVERLOAD_TITLE } from '../engines/engine-copy'
import { Warn, ChevronRight } from '../icons'
import { useThreadEngine, useThreadSession } from './thread-engine'
import { PlanLimitNotice } from './PlanLimitNotice'
import { BillingCard, SignInCard } from './SignInCard'
import { EngineFailureCard, ModelSwitchCard } from './FailureCards'
import { getT, useT } from '../../i18n'

function ContextNotice({ title, detail, stays, quiet }: { title: string; detail?: string | undefined; stays?: true; quiet?: true }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`ctx-notice${stays ? ' tf-stays' : ''}${quiet ? ' is-quiet' : ''}`}>
      <button className="ctx-head" onClick={() => setOpen((o) => !o)}>
        <Warn />
        <span>{title}</span>
        {detail && <ChevronRight className={`ctx-chev${open ? ' open' : ''}`} />}
      </button>
      {open && detail && <div className="ctx-body">{detail}</div>}
    </div>
  )
}

function InterruptNotice() {
  const t = useT()
  const sessionId = useThreadSession()
  const [arriving] = useState(() => !!useStore.getState().freshStop[sessionId])
  useEffect(() => {
    if (!arriving) return
    useStore.setState((s) => {
      const { [sessionId]: _, ...freshStop } = s.freshStop
      return { freshStop }
    })
  }, [arriving, sessionId])
  return (
    <div className={`turn-outcome${arriving ? ' arriving' : ''}`}>
      <svg className="halt" viewBox="0 0 10 10" aria-hidden="true">
        <rect x=".5" y=".5" width="9" height="9" rx="1.2" />
      </svg>
      <span className="to-word">{t('thread.notice.stopped')}</span>
    </div>
  )
}

function NewConversationLine() {
  const t = useT()
  return (
    <div className="compact-mark is-plain is-renewed" role="separator">
      <span className="cm-t">
        <span className="cm-w">{t('thread.renewed.line')}</span>
        <span className="cm-sep" />
        <span>{t('thread.renewed.without')}</span>
      </span>
    </div>
  )
}

interface NoticeHead {
  title: string
  detail?: string
}

const ERROR_TITLE_MAX = 120

export function splitErrorLine(message: string): NoticeHead {
  const body = message.replace(/^API Error:\s*/, '').trim()
  if (body.length <= ERROR_TITLE_MAX) return { title: body }
  const end = body.search(/[.!?](?:\s|$)/)
  const head = end > 0 ? body.slice(0, end + 1) : body
  return { title: head.length > ERROR_TITLE_MAX ? `${head.slice(0, ERROR_TITLE_MAX - 1).trimEnd()}…` : head, detail: body }
}

const OWN_LINE: Partial<Record<string, MessageKey>> = {
  [ANTHROPIC_UNREACHABLE]: 'thread.notice.anthropicUnreachable',
  [ANTHROPIC_KEY_OVERRIDDEN]: 'thread.notice.anthropicKeyOverridden',
  [CODEX_TOO_LARGE_MESSAGE]: 'thread.notice.codexTooLarge',
  [CODEX_BUSY_ELSEWHERE_MESSAGE]: 'thread.notice.codexBusyElsewhere'
}

function ownHead(message: string): NoticeHead {
  if (message.startsWith(FOLDER_GONE))
    return { title: getT()('thread.notice.folderGone', { path: message.slice(FOLDER_GONE.length) }) }
  const signIn = codexSignInLine(message, getT())
  if (signIn) return { title: signIn }
  const key = OWN_LINE[message]
  return splitErrorLine(key ? getT()(key) : message)
}

function failureHead(failure: FailureKind, message: string, engine: AgentEngine): NoticeHead {
  switch (failure) {
    case 'overload':
      return { title: OVERLOAD_TITLE[engine], detail: message }
    case 'context':
      return engine === 'claude'
        ? { title: getT()('thread.compact.windowFull') }
        : { title: getT()('thread.compact.windowFull'), detail: message }
    case 'auth':
    case 'billing':
    case 'refusal':
    case 'model':
    case 'engine':
    case 'other':
      return ownHead(message)
  }
}

function AuthNotice({ id, message, engine, reason }: { reason: AuthReason | undefined; id: string; message: string; engine: AgentEngine }) {
  const kind = useStore((s) => signInCardKind(engine, reason, s))
  return kind ? <SignInCard id={id} kind={kind} message={message} /> : <ContextNotice {...ownHead(message)} />
}

const READABLE: Partial<Record<string, MessageKey>> = {
  'permissions.allow': 'thread.notice.ignoredAllowRules',
  hooks: 'thread.notice.ignoredHooks',
  sandbox: 'thread.notice.ignoredSandbox',
  skillShellLines: 'thread.notice.ignoredShellLines',
  enableAllProjectMcpServers: 'thread.notice.ignoredAllServers'
}

function ignoredName(t: ReturnType<typeof useT>, { name, server }: IgnoredSetting): string {
  const key = READABLE[name]
  if (key) return t(key)
  return server ? `${name} (${server})` : name
}

const namesOneThing = ({ name }: IgnoredSetting): boolean => !READABLE[name] || name === 'enableAllProjectMcpServers'

export function ignoredDetail(t: ReturnType<typeof useT>, settings: IgnoredSetting[]): string {
  const names = settings.map((s) => ignoredName(t, s)).join(', ')
  if (!settings[0]?.untrusted) return t('thread.notice.settingsIgnoredDetail', { names })
  return t('thread.notice.settingsUntrustedDetail', { names, count: settings.length === 1 && namesOneThing(settings[0]) ? 1 : 2 })
}

export function NoticeRow({ id, notice }: { id: string; notice: ThreadNotice }) {
  const t = useT()
  const engine = useThreadEngine()
  switch (notice.kind) {
    case 'stopped':
      return <InterruptNotice />
    case 'new-conversation':
      return <NewConversationLine />
    case 'failed': {
      if (notice.failure === 'auth') return <AuthNotice id={id} reason={notice.authReason} message={notice.message} engine={engine} />
      if (notice.failure === 'billing') return <BillingCard id={id} message={notice.message} />
      if (notice.failure === 'refusal' || notice.failure === 'model')
        return <ModelSwitchCard id={id} failure={notice.failure} message={notice.message} />
      if (notice.failure === 'engine') return <EngineFailureCard id={id} message={notice.message} />
      const row = <ContextNotice {...failureHead(notice.failure, notice.message, engine)} />
      return notice.planLimit ? (
        <PlanLimitNotice id={id} continuedAt={notice.autoContinuedAt}>
          {row}
        </PlanLimitNotice>
      ) : (
        row
      )
    }
    case 'send-failed':
      return <ContextNotice {...splitErrorLine(notice.message)} />
    case 'compact-failed':
      return <ContextNotice title={t('thread.notice.compactFailed')} detail={notice.error} />
    case 'compact-skipped':
      return <ContextNotice quiet title={t('thread.notice.compactSkipped')} detail={t('thread.notice.skipDetail')} />
    case 'settings-ignored':
      return (
        <ContextNotice
          stays
          quiet
          title={t('thread.notice.settingsIgnored')}
          detail={ignoredDetail(t, notice.settings)}
        />
      )
  }
}

export const isCompaction = (it: ThreadItem): boolean => it.role === 'assistant' && it.compact !== undefined

export const isNoticeItem = (it: ThreadItem): boolean => it.role === 'notice' || isCompaction(it)
