// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, join } from 'path'
import type { AgentEvent, AtRiskEntry } from '@shared/protocol'
import type { PresenceMonitor, SessionStore } from '../ports'
import { watchFolder } from '../platform/folder-watch'
import { logger } from '../platform/logger'
import { encodeProjectDir, projectsRoot } from '../transcript'

const wlog = logger('session-watcher')

export function projectsInTranscriptDir(projects: ReadonlyArray<{ id: string; path: string }>, dir: string): string[] {
  const want = dir.toLowerCase()
  return [...new Set(projects.filter((p) => encodeProjectDir(p.path).toLowerCase() === want).map((p) => p.id))]
}

export class SessionWatcher {
  private stopWatching: Array<() => void> = []
  private presenceInterval?: NodeJS.Timeout
  private presenceDebounce?: NodeJS.Timeout
  private refreshTimer?: NodeJS.Timeout
  private pendingProjects: Set<string> | null = new Set()

  public constructor(
    private emit: (event: AgentEvent) => void,
    private presence: PresenceMonitor,
    private store: Pick<SessionStore, 'findByAgentSessionId'>,
    private importAll: () => void,
    private isStreaming: (sessionId: string) => boolean,
    private atRiskRoster: () => AtRiskEntry[] = () => [],
    private externalRunningIds?: () => string[],
    private importProject?: (projectId: string) => boolean,
    private warmSessionIds: () => string[] = () => [],
    private projectsInDir?: (encodedDir: string) => string[],
    private unknownDir?: (encodedDir: string) => void
  ) {}

  public start(): void {
    this.stopWatching = [
      watchFolder(this.presence.sessionsDir, { log: wlog, label: 'presence', create: true }, () => this.schedulePresence()),
      watchFolder(projectsRoot(), { log: wlog, label: 'transcript', create: true, recursive: true }, (name) =>
        this.onProjectsFsEvent(name)
      )
    ]
    this.presenceInterval = setInterval(() => this.emitPresence(), 5000)
  }

  public stop(): void {
    for (const stop of this.stopWatching) stop()
    this.stopWatching = []
    if (this.presenceInterval) clearInterval(this.presenceInterval)
    if (this.presenceDebounce) clearTimeout(this.presenceDebounce)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
  }

  private schedulePresence(): void {
    if (this.presenceDebounce) clearTimeout(this.presenceDebounce)
    this.presenceDebounce = setTimeout(() => this.emitPresence(), 400)
  }

  public emitPresence(): void {
    this.emit({
      type: 'presence',
      runningAgentSessionIds: this.externalRunningIds?.() ?? this.presence.runningAgentSessionIds(),
      atRisk: this.atRiskRoster(),
      warmSessionIds: this.warmSessionIds()
    })
  }

  private onProjectsFsEvent(filename: string): void {
    const [dir, name, ...nested] = filename.split(/[\\/]/)
    if (!dir || !name || nested.length || !name.endsWith('.jsonl') || name.startsWith('agent-')) return
    this.onTranscriptChanged(dir, basename(name, '.jsonl'))
  }

  private onTranscriptChanged(encodedDir: string, agentSessionId: string): void {
    const session = this.store.findByAgentSessionId(agentSessionId)
    if (!session) {
      if (!this.projectsInDir) this.scheduleRefresh(undefined)
      else {
        const owners = this.projectsInDir(encodedDir)
        for (const id of owners) this.scheduleRefresh(id)
        if (!owners.length) this.unknownDir?.(encodedDir)
      }
      return
    }
    if (this.isStreaming(session.id)) return
    this.emit({ type: 'transcript.changed', agentSessionId })
    this.scheduleRefresh(session.projectId)
  }

  private scheduleRefresh(projectId: string | undefined): void {
    if (projectId === undefined || !this.importProject) this.pendingProjects = null
    else this.pendingProjects?.add(projectId)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(() => {
      const scope = this.pendingProjects
      this.pendingProjects = new Set()
      if (this.importScope(scope)) this.emit({ type: 'sessions.refreshed' })
      this.emitPresence()
    }, 1200)
  }

  private importScope(scope: Set<string> | null): boolean {
    if (scope === null || !this.importProject) {
      this.importAll()
      return true
    }
    let changed = false
    for (const id of scope) changed = this.importProject(id) || changed
    return changed
  }
}
