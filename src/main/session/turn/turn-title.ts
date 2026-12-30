// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isUntitled, placeholderTitle } from '@shared/session-title'
import type { AgentRun, Ports } from '../../ports'
import type { WarmParkManager } from '../warm/warm-park'
import type { TurnSeams } from './turn-seams'
import { logger } from '../../platform/logger'

const rlog = logger('turn-title')

const MAX_TITLE_ATTEMPTS = 3

interface TitlePursuit {
  prompt: string
  attempts: number
}

export class AutoTitleController {
  private readonly pursuits = new Map<string, TitlePursuit>()

  public constructor(
    private ports: Pick<Ports, 'sessionStore'>,
    private warmPark: WarmParkManager,
    private seams: TurnSeams
  ) {
    this.seams.events.on('turnEnded', (id, _facts, { parked }) => {
      if (parked) this.retryAtIdle(id)
    })
  }

  public adoptGeneratedTitle(sessionId: string, prompt: string, run: AgentRun): void {
    if (!run.generateSessionTitle) return
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session || session.customTitle) return
    const pursuit = this.pursuits.get(sessionId) ?? { prompt, attempts: 0 }
    if (!isUntitled(session.title) && session.title !== placeholderTitle(pursuit.prompt)) return
    this.pursuits.set(sessionId, pursuit)
    this.request(sessionId, pursuit, run)
  }

  public forgetSession(sessionId: string): void {
    this.pursuits.delete(sessionId)
  }

  private retryAtIdle(sessionId: string): void {
    const pursuit = this.pursuits.get(sessionId)
    if (!pursuit) return
    const session = this.ports.sessionStore.getSession(sessionId)
    const eligible =
      session &&
      !session.customTitle &&
      (isUntitled(session.title) || session.title === placeholderTitle(pursuit.prompt))
    if (!eligible) {
      this.pursuits.delete(sessionId)
      return
    }
    const run = this.warmPark.parkedRun(sessionId)
    if (run?.generateSessionTitle) this.request(sessionId, pursuit, run)
  }

  private request(sessionId: string, pursuit: TitlePursuit, run: AgentRun): void {
    if (pursuit.attempts >= MAX_TITLE_ATTEMPTS) return
    pursuit.attempts++
    void run.generateSessionTitle!(pursuit.prompt).then((title) => {
      if (this.pursuits.get(sessionId) !== pursuit) return
      if (!title) {
        rlog.info(`[${sessionId.slice(0, 8)}] session title attempt ${pursuit.attempts} came back empty`)
        return
      }
      this.pursuits.delete(sessionId)
      const s = this.ports.sessionStore.getSession(sessionId)
      if (!s || s.customTitle || s.title === title) return
      s.title = title
      this.ports.sessionStore.upsertSession(s)
      this.seams.emit({ type: 'sessions.refreshed' })
      run.adoptedTitle?.(title)
    })
  }
}
