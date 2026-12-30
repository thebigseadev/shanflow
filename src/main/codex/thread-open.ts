// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { CODEX_DEFAULT_MODEL, codexAgentSessionId, codexThreadId, codexWireModel, isCodexAgentSessionId } from '@shared/codex'
import type { AgentEvent, ModelId } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { StartTurnParams } from '../ports'
import type { AccountGate } from './account'
import type { ActiveTurns } from './active-turns'
import type { AdoptedThreads } from './adopted-threads'
import type { DeveloperInstructions } from './developer-instructions'
import type { ThreadAppTools } from './mcp/thread-app-tools'
import type { ThreadConfigLayers } from './mcp/thread-config-layers'
import { classifyRpcError, FolderGoneError, ImplicitSteerError, type RpcErrorKind } from './errors'
import type { LoadedThreads } from './loaded-threads'
import type { CodexModelCatalog } from './models'
import { compactConfig, compactLimitOf, skillsConfig, threadConfig, turnStartParams, turnTuple, type TurnRequestInput, type WireChoice } from './options'
import { FoldWatch } from './fold-watch'
import { skillInputs } from './palette/skill-input'
import { reviewConfig } from './review-lock'
import type { RunResult } from './run-hosts'
import type { RpcConnection } from './server/rpc'
import type { CodexServerHandle } from './server/supervisor'
import { openThread, type OpenedThread } from './thread-params'
import { projectSettingsOff } from './project-trust'
import { pluginsOn } from './plugins/codex-plugins'
import { requestTurn, type StartHost } from './turn-request'

export interface PreflightDeps {
  server(): Promise<CodexServerHandle>
  account: AccountGate
  catalog: CodexModelCatalog
}

export interface OpenerDeps extends PreflightDeps {
  folderGone(cwd: string): boolean
  folderTrusted(cwd: string): boolean
  hadMessages(threadId: string): boolean
  loaded: LoadedThreads
  instructions: DeveloperInstructions
  configLayers: ThreadConfigLayers
  activeTurns: ActiveTurns
  appTools: ThreadAppTools
  adopted: AdoptedThreads
  warmed?: WarmedThreads | undefined
}

export interface WarmedThreads {
  settled(sessionId: string): Promise<void>
  takeFresh(sessionId: string): FreshWarm | undefined
}

export interface FreshWarm {
  threadId: string
  events: AgentEvent[]
}

export type OpenerParams = TurnRequestInput & Pick<StartTurnParams, 'sessionId' | 'resume' | 'model' | 'compactAt' | 'forkedFolderNote' | 'nextStepsOff' | 'chromeExtension' | 'board' | 'sessionMap' | 'codexSkillsOff' | 'review' | 'emit' | 'onAgentSessionId'>

type ThreadRef = Pick<OpenedThread, 'threadId' | 'fresh'>

interface ReadyThread {
  handle: CodexServerHandle
  threadId: string
}

const CATALOG_WAIT_MS = 3_000
const UNLOADED: ReadonlySet<RpcErrorKind> = new Set(['not-found', 'not-loaded'])

const log = logger('codex/open')

export class ThreadOpener {
  private sent: string | undefined
  private fold: FoldWatch | undefined
  private adopted: FoldWatch | undefined
  private fellBack = false
  private readonly folderTrusted: boolean

  public constructor(
    private readonly deps: OpenerDeps,
    private readonly params: OpenerParams,
    private readonly startsOver = true
  ) {
    this.folderTrusted = !params.review && deps.folderTrusted(params.cwd)
  }

  public sentModel(): string | undefined {
    return this.sent
  }

  public turnEnded(): void {
    this.adopted?.ended()
  }

  public adoptedFold(): boolean {
    return this.adopted !== undefined
  }

  public continuation(): Partial<RunResult> {
    const resend = this.adopted?.needsResend() ?? false
    this.fold?.dispose()
    return resend ? { needsContinue: true, deliberatelyEnded: false } : {}
  }

  public async startTurn(host: StartHost): Promise<string | undefined> {
    const ready = await this.ready(host)
    if (!ready) return undefined
    if (this.deps.loaded.takeUntold(ready.threadId)) this.params.emit(projectSettingsOff(this.params.sessionId))
    try {
      return await this.request(host, ready.handle, ready.threadId)
    } catch (err) {
      if (!UNLOADED.has(classifyRpcError(err))) throw err
      return this.resumeUnloaded(host, ready.handle, ready.threadId)
    }
  }

  public ready(host: StartHost): Promise<ReadyThread | undefined> {
    return this.readyOn(host, (handle) => this.openOrReuse(handle))
  }

  public readyFresh(host: StartHost): Promise<ReadyThread | undefined> {
    return this.readyOn(host, (handle) => this.open(handle, undefined, 'clear'))
  }

  private async readyOn(host: StartHost, opening: (handle: CodexServerHandle) => Promise<ThreadRef>): Promise<ReadyThread | undefined> {
    if (this.deps.folderGone(this.params.cwd)) throw new FolderGoneError(this.params.cwd)
    const handle = await preflight(this.deps)
    if (host.stopped()) return undefined
    const opened = await opening(handle)
    return this.adopt(host, handle, opened) ? { handle, threadId: opened.threadId } : undefined
  }

  private async resumeUnloaded(host: StartHost, handle: CodexServerHandle, threadId: string): Promise<string | undefined> {
    log.info(`[${this.params.sessionId.slice(0, 8)}] thread ${threadId} unloaded under the turn; resuming once`)
    this.deps.loaded.unmark(threadId)
    const reopened = await this.open(handle, threadId)
    return this.adopt(host, handle, reopened) ? this.request(host, handle, reopened.threadId) : undefined
  }

  private async request(host: StartHost, handle: CodexServerHandle, threadId: string): Promise<string | undefined> {
    const req = { host, handle, threadId, sessionId: this.params.sessionId, activeTurns: this.deps.activeTurns }
    try {
      return await requestTurn(req, (clientId) => this.sendTurn(handle, threadId, clientId))
    } catch (err) {
      if (!(err instanceof ImplicitSteerError)) throw err
      log.warn(`[${this.params.sessionId.slice(0, 8)}] turn/start folded into the live turn ${err.turnId}: the run follows it`)
      this.adopted = this.fold
      return err.turnId
    }
  }

  private adopt(host: StartHost, handle: CodexServerHandle, opened: ThreadRef): boolean {
    if (host.ended()) return false
    if (opened.fresh) this.params.onAgentSessionId(codexAgentSessionId(opened.threadId))
    host.bind(opened.threadId, handle)
    return !host.stopped()
  }

  private async openOrReuse(handle: CodexServerHandle): Promise<ThreadRef> {
    await this.deps.warmed?.settled(this.params.sessionId)
    const threadId = resumeThreadOf(this.params)
    if (threadId === undefined) return this.takeWarmed(handle) ?? this.open(handle, threadId)
    const { loaded } = this.deps
    if (this.loadedAsIs(handle, threadId)) return { threadId, fresh: false }
    if (loaded.has(threadId, handle.generation) || loaded.bare(threadId, handle.generation)) await this.unload(handle, threadId)
    return this.open(handle, threadId)
  }

  private loadedAsIs(handle: CodexServerHandle, threadId: string): boolean {
    return this.deps.loaded.has(threadId, handle.generation) && this.deps.loaded.shapeOf(threadId) === this.shape(handle)
  }

  private takeWarmed(handle: CodexServerHandle): ThreadRef | undefined {
    const warm = this.deps.warmed?.takeFresh(this.params.sessionId)
    if (!warm) return undefined
    if (!this.loadedAsIs(handle, warm.threadId)) return void this.unload(handle, warm.threadId)
    for (const e of warm.events) this.params.emit(e)
    return { threadId: warm.threadId, fresh: true }
  }

  private async unload(handle: CodexServerHandle, threadId: string): Promise<void> {
    this.deps.loaded.unmark(threadId)
    try {
      await handle.rpc.request('thread/unsubscribe', { threadId })
    } catch (err) {
      log.warn(`thread/unsubscribe ${threadId} before re-opening it failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private async open(handle: CodexServerHandle, resumeThreadId: string | undefined, sessionStartSource?: 'clear'): Promise<OpenedThread> {
    const { cwd, additionalDirectories, sessionId } = this.params
    const bus = await this.deps.appTools.open(sessionId, this.params)
    const { text: developerInstructions, layers, trust } = await this.deps.instructions.forThread(handle.rpc, cwd, this.params, this.folderTrusted)
    const config = { ...threadConfig(cwd, additionalDirectories ?? [], trust), ...(this.params.review ? await reviewConfig(handle.rpc, cwd) : {}), ...skillsConfig(this.params.codexSkillsOff), ...bus.config, ...compactConfig(this.limit(handle)) }
    const hadMessages = resumeThreadId !== undefined && this.deps.hadMessages(resumeThreadId)
    const request = { resumeThreadId, startsOver: this.startsOver, hadMessages, cwd, model: this.wire(handle).model, tuple: turnTuple(this.params), config, developerInstructions, sessionStartSource }
    const opened = await openThread(handle.rpc, request).catch((err: unknown) => {
      bus.discard()
      throw err
    })
    bus.bound(opened.threadId)
    this.deps.configLayers.keep(opened.threadId, layers)
    this.deps.loaded.withoutProject(opened.threadId, trust === 'untrusted' && !this.params.review)
    this.sent = opened.resolvedModel
    if (opened.forgot) this.params.emit({ type: 'conversation.renewed', sessionId, itemId: `${opened.threadId}:new` })
    if (opened.adopted) await this.deps.adopted.guide(handle.rpc, opened.threadId, this.params)
    if (this.params.forkedFolderNote) await this.deps.adopted.tellFolder(handle.rpc, opened.threadId, this.params.forkedFolderNote)
    pluginsOn(handle.rpc, cwd).then(
      (on) => this.params.emit({ type: 'session.plugins', sessionId, on }),
      () => undefined
    )
    return opened
  }

  private async sendTurn(handle: CodexServerHandle, threadId: string, clientId: string | undefined): Promise<string> {
    const wire = this.wire(handle)
    this.sent = wire.model ?? this.sent
    this.fold?.dispose()
    this.fold = clientId === undefined ? undefined : new FoldWatch(handle.rpc, threadId, clientId)
    const base = turnStartParams(threadId, this.params, wire)
    const skills = await skillInputs(handle.rpc, this.params.cwd, this.params.prompt)
    const params = { ...base, input: [...base.input, ...skills], ...(clientId === undefined ? {} : { clientUserMessageId: clientId }) }
    return (await handle.rpc.request('turn/start', params)).turn.id
  }

  public shape(handle: CodexServerHandle): string {
    return JSON.stringify([this.params.cwd, this.limit(handle) ?? null, this.params.chromeExtension === true, this.params.nextStepsOff === true, this.params.board === true, this.params.sessionMap === true, this.folderTrusted])
  }

  public limit(handle: CodexServerHandle): number | undefined {
    return compactLimitOf(this.params.compactAt, this.deps.catalog.windowFor(this.wire(handle).model))
  }

  private wire(handle: CodexServerHandle): WireChoice {
    const pick = this.runnable(handle)
    const model = this.deps.catalog.wireSlugFor(pick)
    if (model === undefined) log.warn(`[${this.params.sessionId.slice(0, 8)}] model catalog is cold: model omitted`)
    return { model, efforts: this.deps.catalog.effortsFor(pick), fast: this.deps.catalog.supportsFast(pick) }
  }

  private runnable(handle: CodexServerHandle): ModelId {
    const { model, sessionId, emit } = this.params
    if (this.deps.account.kind(handle.generation) !== 'chatgpt' || !this.deps.catalog.unlisted(model)) return model
    if (!this.fellBack) {
      this.fellBack = true
      log.info(`[${sessionId.slice(0, 8)}] ${model} isn't in the ChatGPT account's catalog: this turn runs on the Codex default`)
      const note = { kind: 'model-fallback' as const, from: codexWireModel(model) ?? model, to: this.deps.catalog.defaultName() ?? 'the Codex default' }
      emit({ type: 'note.added', sessionId, note: { ...note, id: `codex-fallback-${randomUUID()}` } })
    }
    return CODEX_DEFAULT_MODEL
  }
}

export function resumeThreadOf({ resume }: Pick<StartTurnParams, 'resume'>): string | undefined {
  return resume !== undefined && isCodexAgentSessionId(resume) ? codexThreadId(resume) : undefined
}

export async function preflight(deps: PreflightDeps): Promise<CodexServerHandle> {
  const handle = await deps.server()
  await deps.account.ensureSignedIn(handle.rpc, handle.generation)
  await warmCatalog(deps.catalog, handle)
  return handle
}

async function warmCatalog(catalog: CodexModelCatalog, handle: CodexServerHandle): Promise<void> {
  const timeout = new AbortController()
  try {
    await Promise.race([catalog.list(handle.rpc, handle.generation), sleep(CATALOG_WAIT_MS, undefined, { signal: timeout.signal })])
  } catch (err) {
    log.warn(`model/list failed: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    timeout.abort()
  }
}
