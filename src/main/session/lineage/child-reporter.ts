// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  ChildReportRow,
  ChildWorktree,
  CodeReviewOpenFinding,
  HistoryPage,
  Session,
  SessionStatus,
  StoredNestRecord
} from '@shared/protocol'
import { ownsWorktree } from '@shared/protocol'
import { isExternalEngine, sessionEngine } from '@shared/engines'
import { startTitle } from '@shared/nesting'
import type { Ports } from '../../ports'
import type { RunStatusReader } from '../run-status'
import { outcomeWord } from '../../transcript'
import { logger } from '../../platform/logger'
import { capGist, commandName, reportFindings, reportGist, reportsTo, startedByUser } from './report-gist'
import type { TurnEnds, TurnFacts } from '../turn/turn-ends'
import type { TurnOutcomeTracker } from './turn-outcome-tracker'

const log = logger('child-reporter')

const COMMAND_HOLD_MS = 10 * 60_000
const SETTLED: ReadonlySet<SessionStatus> = new Set<SessionStatus>(['idle', 'stopped', 'error'])

interface Snapshot {
  endedAt: number
  facts: TurnFacts
  sent: boolean
}

interface Held extends Snapshot {
  limit: NodeJS.Timeout | undefined
  limitUp: boolean
}

interface Work {
  commands: string[]
  others: number
}

const waitsFor = ({ commands, others }: Work, limitUp: boolean): boolean => others > 0 || (commands.length > 0 && !limitUp)

export interface ChildReporterDeps {
  ports: Pick<Ports, 'sessionStore' | 'chatStore' | 'nestRecords' | 'worktreeGit'>
  status: Pick<RunStatusReader, 'isRunning' | 'isMidTurn' | 'warmHandle' | 'backgroundCount'>
  commands: (sessionId: string) => string[]
  tracker: Pick<TurnOutcomeTracker, 'outcome'>
  ends: Pick<TurnEnds, 'take'>
  history: (sessionId: string) => Promise<HistoryPage>
  deliver: (parentId: string, row: ChildReportRow, quiet: boolean) => void
  tookSend: (childId: string) => boolean
  emit: (event: AgentEvent) => void
}

export class ChildReporter {
  private readonly held = new Map<string, Held>()
  private readonly lastWaits = new Map<string, number>()

  public constructor(private readonly deps: ChildReporterDeps) {}

  public onTurnEnded(childId: string, facts: TurnFacts, compact: boolean): void {
    const sent = this.deps.tookSend(childId)
    if (compact || facts.empty) return this.onBackgroundEnded(childId)
    if (!this.parentOf(childId)) return
    this.holdOrReport(childId, { endedAt: Date.now(), facts, sent })
  }

  public onStatus(childId: string, status: SessionStatus): void {
    if (this.held.has(childId) && SETTLED.has(status)) queueMicrotask(() => this.recheck(childId, 'status'))
  }

  public onParkedReply(childId: string): void {
    if (this.held.has(childId)) return queueMicrotask(() => this.recheck(childId, 'reply'))
    if (!this.parentOf(childId)) return
    this.holdOrReport(childId, { endedAt: Date.now(), facts: this.deps.ends.take(childId), sent: this.deps.tookSend(childId) })
  }

  public onBackgroundEnded(childId: string): void {
    if (this.held.has(childId)) queueMicrotask(() => this.recheck(childId, 'work'))
  }

  public onCommandEnded(childId: string): void {
    if (this.isExternal(childId)) this.onBackgroundEnded(childId)
  }

  public onWarmth(): void {
    for (const [childId, snapshot] of this.held) {
      const { commands, others } = this.work(childId)
      if (this.deps.status.warmHandle(childId) || others || commands.length) continue
      this.report(childId, snapshot)
    }
  }

  public dropSession(sessionId: string): void {
    clearTimeout(this.held.get(sessionId)?.limit)
    this.held.delete(sessionId)
    this.lastWaits.delete(sessionId)
  }

  private holdOrReport(childId: string, snapshot: Snapshot): void {
    const work = this.work(childId)
    if (waitsFor(work, !!this.held.get(childId)?.limitUp)) this.hold(childId, snapshot, work)
    else this.report(childId, snapshot, work.commands)
  }

  private hold(childId: string, snapshot: Snapshot, work: Work): void {
    const held: Held = { limit: undefined, limitUp: false, ...this.held.get(childId), ...snapshot }
    if (!work.others) held.limit ??= this.startLimit(childId, snapshot.endedAt)
    this.held.set(childId, held)
    this.noteWaits(childId, work)
  }

  private startLimit(childId: string, from: number): NodeJS.Timeout {
    const limit = setTimeout(() => this.onLimit(childId), Math.max(0, from + COMMAND_HOLD_MS - Date.now()))
    limit.unref?.()
    return limit
  }

  private onLimit(childId: string): void {
    this.held.get(childId)!.limitUp = true
    if (!this.deps.status.isMidTurn(childId)) this.recheck(childId, 'work')
  }

  private recheck(childId: string, news: 'status' | 'reply' | 'work'): void {
    const was = this.held.get(childId)
    if (!was || this.deps.status.isRunning(childId)) return
    if (!this.parentOf(childId)) return this.dropSession(childId)
    const work = this.work(childId)
    const endedAt = Date.now()
    const replied = (): Snapshot => ({ endedAt, facts: this.deps.ends.take(childId), sent: was.sent })
    if (!waitsFor(work, was.limitUp)) return this.report(childId, news === 'work' ? { ...was, endedAt } : replied(), work.commands)
    this.hold(childId, news === 'reply' ? replied() : was, work)
  }

  private work(childId: string): Work {
    const count = this.deps.status.backgroundCount(childId)
    const commands = this.deps.commands(childId)
    const countHasCommands = !this.isExternal(childId)
    if (!countHasCommands) return { commands, others: count }
    return count ? { commands, others: Math.max(0, count - commands.length) } : { commands: [], others: 0 }
  }

  private isExternal(childId: string): boolean {
    const child = this.deps.ports.sessionStore.getSession(childId)
    return !!child && isExternalEngine(sessionEngine(child))
  }

  private noteWaits(childId: string, { commands, others }: Work): void {
    const count = commands.length + others
    if (this.lastWaits.get(childId) === count) return
    this.lastWaits.set(childId, count)
    this.deps.emit({ type: 'nest.record', sessionId: childId, record: { kind: 'report-waits', at: Date.now(), count } })
  }

  private report(childId: string, snapshot: Snapshot, running: string[] = []): void {
    this.dropSession(childId)
    this.deliver(childId, snapshot, running).catch((e: unknown) =>
      log.warn(`[${childId.slice(0, 8)}] report failed: ${e instanceof Error ? e.message : String(e)}`)
    )
  }

  private async deliver(childId: string, snapshot: Snapshot, running: string[]): Promise<void> {
    const child = this.deps.ports.sessionStore.getSession(childId)
    if (!child) return
    const { gist, byUser, findings } = await this.read(childId, snapshot)
    const outcome = await this.deps.tracker.outcome(child, snapshot.facts)
    const worktree = await this.worktreeOf(child)
    const quiet = byUser || outcome.kind === 'stopped'
    if (snapshot.sent && quiet) return
    const parent = this.parentOf(childId)
    if (!parent) return
    const row: ChildReportRow = {
      childId: child.id,
      title: startTitle(child.title, 0),
      engine: sessionEngine(child),
      outcome,
      gist,
      ...(findings.length && { findings }),
      ...(worktree && { worktree }),
      ...(running.length && { running: running.map(commandName) }),
      ...(this.deps.ports.nestRecords && { report: reportsTo(this.deps.ports.nestRecords.list(child.id), parent.id).length + 1 })
    }
    this.record(child, parent, row, snapshot.endedAt)
    this.deps.deliver(parent.id, row, quiet)
  }

  private async read(childId: string, snapshot: Snapshot): Promise<{ gist: string; byUser: boolean; findings: CodeReviewOpenFinding[] }> {
    const { endedAt, facts } = snapshot
    const why = facts.error ?? ''
    const failed = facts.error !== undefined && !facts.walled
    try {
      const page = await this.deps.history(childId)
      return { gist: failed ? capGist(why) : reportGist(page, endedAt, why), byUser: startedByUser(page, endedAt), findings: reportFindings(page) }
    } catch {
      return { gist: capGist(why), byUser: false, findings: [] }
    }
  }

  private async worktreeOf(child: Session): Promise<ChildWorktree | undefined> {
    if (!child.worktree || !ownsWorktree(child)) return undefined
    const { path, branch, base } = child.worktree
    try {
      const { branchOnlyCommits: _commits, otherRepos: _repos, ...changed } = await this.deps.ports.worktreeGit.facts(path, branch, base)
      return { branch, path, ...changed }
    } catch (e) {
      log.warn(`[${child.id.slice(0, 8)}] worktree not read: ${e instanceof Error ? e.message : String(e)}`)
      return undefined
    }
  }

  private record(child: Session, parent: Session, row: ChildReportRow, at: number): void {
    this.deps.ports.chatStore.appendMessage(child.id, parent.id, {
      fromTitle: child.title,
      text: row.gist || '(no reply text)',
      title: `Reported back · ${outcomeWord(row.outcome)}`,
      auto: true
    })
    const record: StoredNestRecord = { kind: 'reported', at, peerId: parent.id, peerTitle: parent.title }
    this.deps.ports.nestRecords?.append(child.id, record)
    this.deps.emit({ type: 'nest.record', sessionId: child.id, record })
  }

  private parentOf(childId: string): Session | undefined {
    const child = this.deps.ports.sessionStore.getSession(childId)
    if (!child?.parentId || child.archived) return undefined
    const parent = this.deps.ports.sessionStore.getSession(child.parentId)
    return parent && !parent.archived ? parent : undefined
  }
}
