// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RequestScope, Session } from '@shared/protocol'
import { yieldToEventLoop } from '../transcript/stream'
import type { Made } from './created-links'

const COUNTING_RULES = 3
const ENOUGH = 20

export interface Ledger {
  rules: number
  sessions: string[]
}

export interface LookBackDeps {
  ledger: { load(): Ledger; save(ledger: Ledger): void }
  sessions(): Session[]
  read(session: Session): Promise<Made[] | null>
  add(sessionId: string, made: Made[]): Promise<void>
  count(projectId: string): number
}

export class LookBack {
  private readonly looked: Set<string>
  private readonly busy = new Set<string>()

  public constructor(private readonly deps: LookBackDeps) {
    const { rules, sessions } = deps.ledger.load()
    this.looked = new Set(rules === COUNTING_RULES ? sessions : [])
  }

  public async run(scope: RequestScope): Promise<void> {
    const sessions = this.deps.sessions()
    if ('sessionId' in scope) return this.look(sessions.filter((s) => s.id === scope.sessionId))
    if (this.busy.has(scope.projectId)) return
    this.busy.add(scope.projectId)
    const newestFirst = sessions.filter((s) => s.projectId === scope.projectId).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    await this.look(newestFirst, () => this.deps.count(scope.projectId) >= ENOUGH).finally(() => this.busy.delete(scope.projectId))
  }

  private async look(sessions: Session[], enough = () => false): Promise<void> {
    const before = this.looked.size
    for (const session of sessions) {
      if (enough()) break
      if (this.looked.has(session.id) || this.busy.has(session.id)) continue
      this.busy.add(session.id)
      await this.lookAt(session).finally(() => this.busy.delete(session.id))
    }
    if (this.looked.size > before) this.deps.ledger.save({ rules: COUNTING_RULES, sessions: [...this.looked] })
  }

  private async lookAt(session: Session): Promise<void> {
    await yieldToEventLoop()
    const made = await this.deps.read(session).catch(() => null)
    if (!made) return
    if (made.length) await this.deps.add(session.id, made)
    this.looked.add(session.id)
  }
}
