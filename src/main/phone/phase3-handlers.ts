// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { Translator } from '@shared/i18n'
import { modelLabelFromRaw, sessionRoot, type AgentEngine, type ChangeType, type DiffLine, type PermissionMode, type Project, type Session } from '@shared/protocol'
import type { SessionOptions, SupportedModel } from '@shared/protocol'
import type { TimelinePoint, TimelinePointDiff } from '@shared/protocol'
import { engineDefaults, type AppTier } from '@shared/options'
import { onUnknownComputer } from '../platform/other-computer'
import { CallError } from './call-error'
import { choicesFor } from './session-choices'
import type { PhoneOnlyHandlers } from './rpc-router'
import { FILE_MAX_BYTES, FILE_MAX_LINES, isRelativePath, type ChangedFile, type FileDiff, type SessionFile } from './wire'

export interface Phase3Deps {
  session(id: string): Session | undefined
  project(id: string): Project | undefined
  timeline: {
    snapshot(sessionId: string): { points: TimelinePoint[] } | null
    pointDiff(sessionId: string, pointId: string): TimelinePointDiff
  }
  appTier(): AppTier
  modeOf(session: Session): PermissionMode
  engines(): Promise<{ engine: AgentEngine; installed: boolean; signedIn: boolean }[]>
  newSessionEngine(): AgentEngine | undefined
  createSession(projectId: string, engine: AgentEngine): Promise<Session>
  sendPrompt(sessionId: string, prompt: string, clientMsgId: string): Promise<unknown>
  refreshed(): void
  saveOptions(sessionId: string, options: Partial<SessionOptions>): void
  models(): Promise<SupportedModel[]>
  t: Translator['t']
}

const SNIFF_BYTES = 8192
const MAX_DIFF_LINES = 5_000
const BORN = new Set<ChangeType>(['A', 'N'])

const wirePath = (p: string): string => p.split(sep).join('/')
const escapes = (rel: string): boolean => rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)

function combined(first: ChangeType, next: ChangeType): ChangeType | null {
  if (BORN.has(first)) return next === 'D' ? null : first
  return first === 'D' && BORN.has(next) ? 'M' : next
}

export function phase3Handlers(d: Phase3Deps): Omit<PhoneOnlyHandlers, 'getSessionLabels' | 'getWorkspaces' | 'getSessionChoices' | 'setSessionChoice'> {
  const turns = (sessionId: string): TimelinePoint[] =>
    (d.timeline.snapshot(sessionId)?.points ?? []).filter((p) => p.sessionId === sessionId).sort((a, b) => a.at - b.at)

  const changes = (sessionId: string): ChangedFile[] => {
    const files = new Map<string, ChangedFile | null>()
    for (const point of turns(sessionId))
      for (const f of point.files) {
        const path = wirePath(f.path)
        if (f.outside || !isRelativePath(path)) continue
        const prev = files.get(path)
        if (prev === undefined) files.set(path, { path, changeType: f.changeType, additions: f.additions, deletions: f.deletions })
        else {
          const changeType = combined(prev?.changeType ?? 'D', f.changeType)
          files.set(path, changeType && { path, changeType, additions: (prev?.additions ?? 0) + f.additions, deletions: (prev?.deletions ?? 0) + f.deletions })
        }
      }
    return [...files.values()].filter((f): f is ChangedFile => !!f)
  }

  return {
    getSessionChanges: changes,
    getSessionFileDiff: (sessionId, path) => {
      const file = changes(sessionId).find((f) => f.path === path)
      if (!file) return null
      const hunks: DiffLine[] = []
      let truncated = false
      for (const point of turns(sessionId)) {
        const edit = d.timeline.pointDiff(sessionId, point.pointId).files.find((f) => wirePath(f.path) === path)
        if (!edit) continue
        hunks.push(...edit.hunks)
        truncated ||= !!edit.truncated
      }
      if (hunks.length > MAX_DIFF_LINES) truncated = true
      return { ...file, hunks: hunks.slice(0, MAX_DIFF_LINES), ...(truncated ? { truncated } : {}) } satisfies FileDiff
    },
    readSessionFile: async (sessionId, path) => {
      const session = d.session(sessionId)
      return session ? readWithin(sessionRoot(session), path) : { kind: 'missing' }
    },
    getNewSessionSetup: async (projectId) => {
      const project = d.project(projectId)!
      const [engines, models] = await Promise.all([d.engines(), d.models()])
      return {
        engine: d.newSessionEngine() ?? 'claude',
        engines: engines
          .filter((e) => e.installed)
          .map(({ engine, signedIn }) => {
            const tier = engineDefaults(engine, project.settings, d.appTier())
            const mode = d.modeOf({ id: '', projectId, projectPath: project.path, ...(engine === 'claude' ? {} : { engine }), options: {} } as unknown as Session)
            return {
              engine,
              signedIn,
              model: modelLabelFromRaw(tier.model),
              mode,
              choices: choicesFor(engine, { model: tier.model, thinking: tier.thinking, permissionMode: mode }, models, d.t)
            }
          })
      }
    },
    startSession: async (projectId, engine, prompt, { clientMsgId, model, effort, mode }) => {
      const session = await d.createSession(projectId, engine)
      const picks = { ...(model ? { model } : {}), ...(effort ? { thinking: effort } : {}), ...(mode ? { permissionMode: mode } : {}) }
      if (Object.keys(picks).length) d.saveOptions(session.id, picks)
      d.refreshed()
      await d.sendPrompt(session.id, prompt, clientMsgId)
      return { sessionId: session.id }
    }
  }
}

async function readWithin(root: string, path: string): Promise<SessionFile> {
  const realRoot = await realpath(root)
  if (onUnknownComputer(path, [realRoot])) throw new CallError('bad-args', 'outside the session')
  let real: string
  try {
    real = await realpath(resolve(realRoot, path))
  } catch {
    return { kind: 'missing' }
  }
  if (escapes(relative(realRoot, real))) throw new CallError('bad-args', 'outside the session')
  const info = await stat(real)
  if (!info.isFile()) return { kind: 'missing' }
  if (info.size > FILE_MAX_BYTES) return { kind: 'too-big' }
  const bytes = await readFile(real)
  if (bytes.subarray(0, SNIFF_BYTES).includes(0)) return { kind: 'binary' }
  const lines = bytes.toString('utf8').split('\n')
  return { kind: 'text', text: lines.slice(0, FILE_MAX_LINES).join('\n'), lines: lines.length }
}
