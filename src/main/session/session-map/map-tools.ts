// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { PermissionMode, Session } from '@shared/protocol'
import type { AppToolServer, SessionStore } from '../../ports'
import { SESSION_MAP_SERVER } from '../../app-mcp-names'
import { mapReadReply } from './map-read'
import { MapTargets } from './map-target'
import { SESSION_MAP_TOOLS, UPDATE_SHAPE } from './map-tool-defs'
import { MapUpdate, asksNothing } from './map-update'
import type { SessionMapCore, SessionMapCoreRef } from './session-map-core'

export interface SessionMapToolDeps {
  core: SessionMapCoreRef
  sessions: Pick<SessionStore, 'getSession' | 'listSessions'>
  modeOf(sessionId: string): PermissionMode | undefined
  isReview(sessionId: string): boolean
  onRead?(sessionId: string): void
}

const UNAVAILABLE = "The Session map isn't available right now."
const NOT_OPENED = "This project has no Session map yet: the user hasn't opened it."
const IN_PLAN = "Error: the Session map can't be changed in Plan mode, only read."
const IN_REVIEW = "Error: a review can't change the Session map, only read it."
const ASKS_NOTHING = 'Error: say what to change: add, take_off, guidelines, remove_guidelines or dispatcher.'

class SessionMapTools {
  public constructor(private readonly deps: SessionMapToolDeps) {}

  public async call(origin: string, tool: string, args: Record<string, unknown>): Promise<string> {
    const core = this.deps.core.current
    const caller = this.deps.sessions.getSession(origin)
    if (!core || !caller) return UNAVAILABLE
    if (!core.isOn(caller.projectId)) return NOT_OPENED
    if (tool === 'session_map_read') return this.read(core, caller)
    if (tool === 'session_map_update') return this.update(core, caller, args)
    return `Error: unknown tool "${tool}" on ${SESSION_MAP_SERVER}.`
  }

  private async read(core: SessionMapCore, caller: Session): Promise<string> {
    const { projectId } = caller
    const counts = await core.counts(projectId)
    const sessions = this.deps.sessions.listSessions()
    this.deps.onRead?.(caller.id)
    return mapReadReply(core.get(projectId), counts, { sessions, projectId, targets: new MapTargets(sessions, caller) })
  }

  private async update(core: SessionMapCore, caller: Session, raw: Record<string, unknown>): Promise<string> {
    const { id, title, projectId } = caller
    if (this.deps.isReview(id)) return IN_REVIEW
    if (this.deps.modeOf(id) === 'plan') return IN_PLAN
    const args = z.object(UPDATE_SHAPE).safeParse(raw)
    if (!args.success) return 'Error: invalid arguments for session_map_update.'
    if (asksNothing(args.data)) return ASKS_NOTHING
    const update = new MapUpdate(new MapTargets(this.deps.sessions.listSessions(), caller), args.data)
    const { add, commands } = update.change
    const map = core.get(projectId)
    const by = { kind: 'session' as const, sessionId: id, name: title }
    const nothing = !add.length && !commands.length
    return update.reply(nothing ? { before: map, map, added: [], refused: [] } : await core.applyForAgent(projectId, { by, add, commands }))
  }
}

export function sessionMapToolServer(deps: SessionMapToolDeps): AppToolServer {
  const tools = new SessionMapTools(deps)
  return { name: SESSION_MAP_SERVER, tools: SESSION_MAP_TOOLS, call: (origin, tool, args) => tools.call(origin, tool, args) }
}
