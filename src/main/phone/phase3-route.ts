// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import { isConfigCommand, isLoopCommand } from '@shared/slash-commands'
import { CallError, desktopOnly, id, MAX_ID, MAX_TEXT } from './call-error'
import { checkPicks, picksOf, type Picks } from './phase4-route'
import type { PhoneCallHost, PhoneHandlers } from './rpc-router'
import { isRelativePath, type FileDiff } from './wire'

export type Phase3Call = 'sessionChanges' | 'fileDiff' | 'readSessionFile' | 'newSessionSetup' | 'startSession'

const PHASE3 = new Set<string>(['sessionChanges', 'fileDiff', 'readSessionFile', 'newSessionSetup', 'startSession'])
const MAX_STARTED = 200

export const isPhase3 = (call: string): call is Phase3Call => PHASE3.has(call)

const relPath = (v: unknown): string => {
  if (!isRelativePath(v)) throw new CallError('bad-args', 'path')
  return v
}

export class Phase3Route {
  private readonly started = new Map<string, Promise<{ sessionId: string }>>()

  public constructor(
    private readonly handlers: () => PhoneHandlers,
    private readonly session: (args: unknown[], i: number) => Promise<Session>,
    private readonly shared: (projectId: string) => boolean
  ) {}

  public call(call: Phase3Call, args: unknown[], host: PhoneCallHost): Promise<unknown> {
    switch (call) {
      case 'sessionChanges':
        return this.session(args, 0).then((s) => this.handlers().getSessionChanges(s.id))
      case 'fileDiff':
        return this.diff(args)
      case 'readSessionFile':
        return this.read(args)
      case 'newSessionSetup':
        return this.project(args[0]).then((p) => this.handlers().getNewSessionSetup(p))
      case 'startSession':
        return this.start(args, host)
    }
  }

  private async diff(args: unknown[]): Promise<FileDiff> {
    const s = await this.session(args, 0)
    const path = relPath(args[1])
    const edited = await this.handlers().getSessionChanges(s.id)
    const diff = edited.some((f) => f.path === path) ? await this.handlers().getSessionFileDiff(s.id, path) : null
    if (!diff) throw new CallError('not-found', 'not edited in this session')
    return diff
  }

  private async read(args: unknown[]): Promise<unknown> {
    const path = relPath(args[1])
    const s = await this.session(args, 0)
    return this.handlers().readSessionFile(s.id, path)
  }

  private async project(v: unknown): Promise<string> {
    const projectId = id([v], 0)
    if (!(await this.handlers().listProjects()).some((p) => p.id === projectId)) throw new CallError('not-found', 'no such project')
    if (!this.shared(projectId)) throw new CallError('not-shared', 'project not shared')
    return projectId
  }

  private async start(args: unknown[], host: PhoneCallHost): Promise<{ sessionId: string }> {
    const [projectId, engine, prompt, params] = args
    const cid = (params as { clientMsgId?: unknown } | undefined)?.clientMsgId
    if (typeof cid !== 'string' || !cid || cid.length > MAX_ID) throw new CallError('bad-args', 'clientMsgId')
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_TEXT) throw new CallError('bad-args', 'prompt')
    const picks = picksOf(params)
    const prior = this.started.get(cid)
    if (prior) return prior
    const launched = this.launch({ projectId, engine, prompt, cid, picks }, host)
    this.started.set(cid, launched)
    if (this.started.size > MAX_STARTED) this.started.delete(this.started.keys().next().value!)
    launched.catch(() => this.started.delete(cid))
    return launched
  }

  private async launch(
    { projectId, engine, prompt, cid, picks }: { projectId: unknown; engine: unknown; prompt: string; cid: string; picks: Picks },
    host: PhoneCallHost
  ): Promise<{ sessionId: string }> {
    const project = await this.project(projectId)
    if (isLoopCommand(prompt)) throw desktopOnly('schedules are made on the computer')
    if (isConfigCommand(prompt)) throw desktopOnly('settings are changed on the computer')
    const choice = (await this.handlers().getNewSessionSetup(project)).engines.find((e) => e.engine === engine)
    if (!choice) throw new CallError('bad-args', 'engine')
    if (Object.keys(picks).length) {
      if (!choice.choices) throw new CallError('bad-args', 'choices')
      checkPicks(picks, choice.choices)
    }
    if (!choice.signedIn) throw desktopOnly('sign in on the computer')
    if ((picks.mode ?? choice.mode) === 'bypass') throw desktopOnly('bypass session')
    const { sessionId } = await this.handlers().startSession(project, choice.engine, prompt, { clientMsgId: cid, ...picks })
    host.via(sessionId, cid)
    return { sessionId }
  }
}
