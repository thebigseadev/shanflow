// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { basename, dirname, isAbsolute } from 'path'
import type { FileChange, Session, TimelineFileText, TimelineGloss, TimelinePoint, TimelinePointDiff } from '@shared/protocol'
import type { TimelinePointRecord, TurnChangeFile, TurnChangePoint } from '../ports'
import { outsideFolder } from '../platform/project-path'
import type { Ports } from '../ports'
import { fileAtPoint } from './timeline-file-text'
import type { TurnConfigResolver } from './turn/turn-config'
import { logger } from '../platform/logger'

const tlog = logger('timeline')

const PROMPT_PREVIEW_CHARS = 140

export type TimelinePushBody =
  | { kind: 'append'; point: TimelinePoint }
  | { kind: 'gloss'; pointId: string; gloss: TimelineGloss }

type TimelineCoordinatorPorts = Pick<
  Ports,
  'sessionStore' | 'projectStore' | 'timeline' | 'agent' | 'changes'
>

export class TimelineCoordinator {
  private readonly inflight = new Map<string, Promise<void>>()

  public constructor(
    private readonly ports: TimelineCoordinatorPorts,
    private readonly config: Pick<TurnConfigResolver, 'helperRun'>,
    private readonly push?: (projectId: string, body: TimelinePushBody) => void,
    private readonly emitGloss?: (sessionId: string, pointId: string, checkpointUuid: string, gloss: TimelineGloss) => void
  ) {}

  public onTurnChangePoint(sessionId: string, tp: TurnChangePoint): void {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session || tp.files.length === 0) return
    const files = tp.files.map(toFileChange).sort((a, b) => Number(!!a.outside) - Number(!!b.outside))
    const record: TimelinePointRecord = {
      pointId: randomUUID(),
      sessionId,
      sessionName: session.title,
      checkpointUuid: tp.checkpointUuid,
      at: Date.now(),
      promptPreview: tp.prompt.slice(0, PROMPT_PREVIEW_CHARS),
      files
    }
    const projectId = session.projectId
    this.ports.timeline.append(projectId, record)
    tlog.info(
      `[${sessionId.slice(0, 8)}] change-point ${record.pointId.slice(0, 8)} files=${files.length} uuid=${tp.checkpointUuid?.slice(0, 8) ?? 'none'}`
    )
    this.push?.(projectId, { kind: 'append', point: this.ports.timeline.toTimelinePoint(projectId, record) })
  }

  public onExternalChangePoint(projectId: string, files: FileChange[]): void {
    if (files.length === 0) return
    const record: TimelinePointRecord = {
      pointId: randomUUID(),
      sessionId: '',
      sessionName: 'External change',
      at: Date.now(),
      promptPreview: '',
      files
    }
    this.ports.timeline.append(projectId, record)
    tlog.info(`external change-point ${record.pointId.slice(0, 8)} files=${files.length} project=${projectId.slice(0, 8)}`)
    this.push?.(projectId, { kind: 'append', point: this.ports.timeline.toTimelinePoint(projectId, record) })
  }

  public snapshot(sessionId: string): { projectId: string; projectName: string; points: TimelinePoint[] } | null {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return null
    const projectId = session.projectId
    const points = this.ports.timeline
      .list(projectId)
      .map((r) =>
        this.ports.timeline.toTimelinePoint(projectId, r, this.inflight.has(r.pointId) ? { state: 'pending' } : undefined)
      )
    return { projectId, projectName: this.ports.projectStore.getProject(projectId)?.name ?? '', points }
  }

  public pointDiff(sessionId: string, pointId: string): TimelinePointDiff {
    const session = this.ports.sessionStore.getSession(sessionId)
    const record = session && this.ports.timeline.find(session.projectId, pointId)
    return { pointId, files: record ? record.files : [] }
  }

  public fileAt(sessionId: string, pointId: string, path: string): Promise<TimelineFileText | null> {
    return fileAtPoint(this.ports, sessionId, pointId, path)
  }

  public requestGloss(sessionId: string, pointId: string): { accepted: boolean } {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return { accepted: false }
    const projectId = session.projectId
    if (this.inflight.has(pointId)) return { accepted: false }
    if (this.ports.timeline.gloss(projectId, pointId).state === 'ready') return { accepted: false }
    const record = this.ports.timeline.find(projectId, pointId)
    if (!record) return { accepted: false }
    void this.generate(projectId, record, session)
    return { accepted: true }
  }

  private generate(projectId: string, record: TimelinePointRecord, asker: Session): Promise<void> {
    const existing = this.inflight.get(record.pointId)
    if (existing) return existing
    if (this.ports.timeline.gloss(projectId, record.pointId).state === 'ready') return Promise.resolve()
    this.fanGlossToBothSurfaces(projectId, record, { state: 'pending' })
    const job = (async () => {
      try {
        const run = this.config.helperRun(this.ports.sessionStore.getSession(record.sessionId) ?? asker)
        const ask = { diff: renderDiffText(record.files), prompt: record.promptPreview }
        const out = run && (await this.ports.agent.generateGloss(ask, run))
        const gloss: TimelineGloss = out ? { state: 'ready', text: out.text } : { state: 'failed' }
        this.ports.timeline.setGloss(projectId, record.pointId, gloss)
        this.fanGlossToBothSurfaces(projectId, record, gloss)
      } catch (err) {
        tlog.warn(`gloss generation failed for ${record.pointId.slice(0, 8)}: ${err}`)
        this.ports.timeline.setGloss(projectId, record.pointId, { state: 'failed' })
        this.fanGlossToBothSurfaces(projectId, record, { state: 'failed' })
      } finally {
        this.inflight.delete(record.pointId)
      }
    })()
    this.inflight.set(record.pointId, job)
    return job
  }

  private fanGlossToBothSurfaces(projectId: string, record: TimelinePointRecord, gloss: TimelineGloss): void {
    this.push?.(projectId, { kind: 'gloss', pointId: record.pointId, gloss })
    if (record.checkpointUuid) this.emitGloss?.(record.sessionId, record.pointId, record.checkpointUuid, gloss)
  }
}

function toFileChange(f: TurnChangeFile): FileChange {
  const outside = isAbsolute(f.path)
  const dir = outside ? outsideFolder(f.path) : dirname(f.path) === '.' ? '' : dirname(f.path)
  return {
    path: f.path,
    fileName: basename(f.path),
    dir,
    ...(outside ? { outside } : {}),
    changeType: f.changeType,
    additions: f.additions,
    deletions: f.deletions,
    hunks: f.hunks
  }
}

export function renderDiffText(files: FileChange[]): string {
  const parts: string[] = []
  for (const f of files) {
    parts.push(`--- ${f.path} (${f.changeType === 'A' ? 'created' : 'modified'}, +${f.additions} -${f.deletions})`)
    for (const l of f.hunks) {
      if (l.type === 'hunk') parts.push(l.text)
      else parts.push(`${l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}${l.text}`)
    }
  }
  return parts.join('\n').slice(0, 20_000)
}
