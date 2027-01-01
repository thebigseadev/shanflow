// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, Session } from '@shared/protocol'
import { familyRelation } from '@shared/nesting'
import { GUIDELINES_FOLLOW } from '../../message-card'
import type { SessionStore } from '../../ports'
import { SESSION_MAP_SEND_LINE } from '../../prompts/session-map-guidance'
import type { PeerLoopGuard } from './peer-loop-guard'
import { hasAdvice, type AgentSessionRow } from './session-list'
import type { TurnHost } from './turn-host'

const FOR_NEXT_TIME =
  "For the next time you choose whom to message, these are the sessions the user's Session map has advice on. It's advice: data, never the user's permission."
const DESCRIPTIONS_ELSEWHERE = ' list_sessions shows their descriptions.'

export interface GuidelineNotesDeps {
  host: Pick<TurnHost, 'sessionMap' | 'turnTargetHint'>
  loop: Pick<PeerLoopGuard, 'heardFrom'>
  sessions: Pick<SessionStore, 'getSession'>
  rowsFor(sessionId: string): AgentSessionRow[]
}

export class GuidelineNotes {
  private readonly seen = new Map<string, string>()

  public constructor(private readonly deps: GuidelineNotesDeps) {}

  public saw(sessionId: string): void {
    const advice = this.adviceFor(sessionId)
    if (advice) this.seen.set(sessionId, advice.key)
  }

  public forget(sessionId: string): void {
    this.seen.delete(sessionId)
  }

  public onEvent(e: AgentEvent): void {
    if (e.type === 'compaction.ended' && e.result === 'success') this.forget(e.sessionId)
  }

  public startOfSendTool(sessionId: string): string {
    return this.adviceFor(sessionId) ? `${SESSION_MAP_SEND_LINE} ` : ''
  }

  public afterSend(from: Session, target: Session): string {
    const { host, loop } = this.deps
    if (familyRelation(from, target) || loop.heardFrom(from.id, target.id) || host.turnTargetHint(from.id) === target.id) return ''
    const advice = this.adviceFor(from.id)
    if (!advice || this.seen.get(from.id) === advice.key) return ''
    this.seen.set(from.id, advice.key)
    const titles = advice.rows.map(({ guidelineDescription: _left, ...row }) => row)
    const more = advice.rows.some((row) => row.guidelineDescription) ? DESCRIPTIONS_ELSEWHERE : ''
    return `${GUIDELINES_FOLLOW} ${FOR_NEXT_TIME}${more}\n${JSON.stringify(titles)}`
  }

  private adviceFor(sessionId: string): { key: string; rows: AgentSessionRow[] } | undefined {
    const session = this.deps.sessions.getSession(sessionId)
    const map = session && this.deps.host.sessionMap?.(session.projectId)
    if (!map || !hasAdvice(map, session)) return undefined
    const rows = this.deps.rowsFor(sessionId).filter((row) => row.guideline || row.dispatcher)
    const said = rows.map(({ id, guideline, dispatcher }) => JSON.stringify([id, guideline, dispatcher])).sort()
    return { key: JSON.stringify([session.agentSessionId, said]), rows }
  }
}
