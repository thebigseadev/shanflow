// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngine } from '@shared/engines'
import { codexSignInLine, firstSentence } from '@shared/codex'
import type { AgentEvent, Session } from '@shared/protocol'
import { AGY_SIGN_IN_TITLE, AGY_VERIFY_TITLE, CODEX_SIGN_IN_TITLE, claudeAuthTitle, codexSignInKind } from '@shared/sign-in-title'
import type { Ports, SessionStore, TurnNotices } from '../../ports'
import type { GateRegistry } from '../gates/gate-registry'
import type { SessionReads } from '../session-reads'
import { turnGist } from '../schedule/run-reporter'
import type { TurnFacts } from './turn-ends'
import type { TurnEvents, TurnFinish } from './turn-events'
import { mainT } from '../../i18n/main-translator'

export interface TurnEndNoticeDeps {
  notices: TurnNotices
  enabled(): boolean
  sessions: Pick<SessionStore, 'getSession'>
  waitsOnUser(sessionId: string): boolean
  gist(sessionId: string): Promise<string>
  emit(event: AgentEvent): void
  codexApiKeyLogin(): Promise<boolean>
}

const NOTICE_MAX_CHARS = 140

async function failureLine(session: Session, { error = '', authReason }: TurnFacts, deps: TurnEndNoticeDeps): Promise<string> {
  if (!authReason) return error
  switch (sessionEngine(session)) {
    case 'claude': return claudeAuthTitle(authReason)
    case 'antigravity': return authReason === 'verify' ? AGY_VERIFY_TITLE : AGY_SIGN_IN_TITLE
    case 'codex': {
      const kind = codexSignInKind(authReason, authReason === 'rejected' && await deps.codexApiKeyLogin())
      if (kind) return mainT().t(CODEX_SIGN_IN_TITLE[kind])
      const line = codexSignInLine(error, mainT().t)
      return line ? firstSentence(line) : error
    }
  }
}

export function subscribeTurnEndNotices(events: TurnEvents, deps: TurnEndNoticeDeps): void {
  events.on('turnEnded', (sessionId, facts, finish) => {
    if (!notifies(facts, finish) || !deps.enabled() || deps.waitsOnUser(sessionId)) return
    const session = deps.sessions.getSession(sessionId)
    if (!session) return
    const failed = facts.error !== undefined
    const text = failed ? failureLine(session, facts, deps) : deps.gist(sessionId).catch(() => '')
    void text.then((t) => {
      if (deps.notices.inFront()) deps.emit({ type: 'turn.notice', sessionId, failed, text: noticeLine(t) })
      else deps.notices.show(turnEndNotice(session.title, failed, t), sessionId)
    })
  })
}

export function wireTurnEndNotices(
  events: TurnEvents,
  ports: Pick<Ports, 'turnNotices' | 'settings' | 'sessionStore' | 'codexEngine'>,
  parts: { gates: Pick<GateRegistry, 'hasOpenGate'>; reads: Pick<SessionReads, 'getHistory'>; emit(event: AgentEvent): void }
): void {
  const notices = ports.turnNotices
  if (!notices) return
  subscribeTurnEndNotices(events, {
    notices,
    enabled: () => ports.settings.getSettings().notifyOnTurnEnd,
    sessions: ports.sessionStore,
    waitsOnUser: (id) => parts.gates.hasOpenGate(id),
    gist: turnGist((id, opts) => parts.reads.getHistory(id, opts)),
    emit: parts.emit,
    codexApiKeyLogin: async () => (await ports.codexEngine?.auth().catch(() => undefined))?.account === 'apiKey'
  })
}

export function notifies(facts: TurnFacts, finish: TurnFinish): boolean {
  return !finish.compact && !finish.queuedNext && !facts.stopped && !facts.interrupted && !facts.empty && !facts.walled
}

export function turnEndNotice(title: string, failed: boolean, text: string): { title: string; body: string } {
  const { t } = mainT()
  const name = title || t('main.notice.aSession')
  return { title: t(failed ? 'main.notice.turn.failed' : 'main.notice.turn.finished', { title: name }), body: noticeLine(text) }
}

export function noticeLine(text: string): string {
  const para = text.trim().split(/\n\s*\n/)[0] ?? ''
  const plain = para
    .replace(/^\s*(#+|[-*]|\d+\.)\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (plain.length <= NOTICE_MAX_CHARS) return plain
  const cut = plain.slice(0, NOTICE_MAX_CHARS)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}
