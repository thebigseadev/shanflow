// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { agyConversationId, agyThoughtLevel, agyWireModel } from '@shared/antigravity'
import type { AgyTerminalRun, AsideError, AsideQuestion, EngineAuth, EngineSkill, EngineRecheck, ModelId, SupportedModel } from '@shared/protocol'
import { logger } from '../platform/logger'
import { psProcessTable } from '../platform/process-table'
import { WeeklyLimitHistory } from '../stats/weekly-limit-history'
import type { AgentRun, AsideAnswer, AsideStream, CarriedConversation, CrossAgentOutcome, CrossAgentRunner, CrossAgentSink, CrossAgentSpec, ResolvedAsideSource, ExternalEnginePort, PtyCommand, SignInTerminal, StartTurnParams, WarmFacts } from '../ports'
import type { CarryText } from '../transcript'
import { AgyAppTools } from './app-tools'
import { workspacesOf } from './conversation'
import type { AntigravityEngineDeps } from './engine-deps'
import { HistoryCache } from './history-cache'
import { AgyMcpRoster } from './mcp-roster'
import { AgyMcpConfig } from './config/agy-mcp-config'
import { PromptLedgers } from './ledger'
import { TurnRecords } from './turn-records'
import { AGY_PROFILE_DEFAULTS } from './acp/agy-profile'
import { AcpAsides } from './acp/aside'
import { AcpAuth } from './acp/auth'
import { AgyWindows } from './acp/compact'
import { AcpCrossAgents } from './acp/cross-agent'
import { AcpHandoffs } from './acp/handoff'
import { AGY_CARRY_BYTES } from './acp/handoff-frame'
import { locateAgy, type AgyLocation } from './acp/locate'
import { agySetupCommand, setupInputOf } from './acp/setup-command'
import { agyDefaultPick, toSupportedModels } from './acp/models'
import { AcpPalette } from './acp/palette'
import { AgyPlugins } from './acp/plugins'
import { acpEnv, spawnAgy, type SpawnAgy } from './acp/process'
import { AcpRecordStore } from './acp/record'
import { AgyImports } from './acp/agy-imports'
import { AgyOwnSessions } from './acp/own-sessions'
import { agyAccountEmail, agyDataDir, agyGlobalSkills, agyMarketplaces, agyMcpConfigStamp } from './local/agy-data'
import { agyOwnKey, type AgyOwnKey } from './local/own-key'
import { runsOwnCommands, unlessOwnCommands, waitsForYes } from './local/project-files'
import { runsCommandsUnasked } from './local/settings'
import { AgySummaries } from './local/summaries'
import { AgySubAgents } from './local/sub-agents'
import { AgyWorkflowAgents } from './local/workflow-agents'
import { AcpRemote } from './acp/remote'
import { AcpRun, type AcpRunDeps } from './acp/run'
import { openRequestOf } from './acp/run-open'
import { AcpSessions, type OpenRequest } from './acp/sessions'
import { typeSignOut } from './acp/sign-out'
import { typeMcp } from './acp/mcp-sign-in'
import { AgyMcpWait } from './acp/mcp-wait'
import { AcpTranscripts } from './acp/transcripts'
import { agentsSkills } from './acp/workspace-skills'
import type { SessionUpdate } from './acp/wire/types'
import { AgyUsage, agyPlanWeek } from './acp/usage'
import { AgyUpdater } from './acp/update'

const log = logger('antigravity/engine')

export class AntigravityEngine implements ExternalEnginePort, CrossAgentRunner {
  public readonly engine = 'antigravity' as const
  public readonly carryBytes = AGY_CARRY_BYTES
  public readonly transcripts: AcpTranscripts
  public readonly records: TurnRecords
  public readonly palette: AcpPalette
  public readonly plugins: AgyPlugins
  public readonly mcp: AgyMcpRoster
  public readonly mcpConfig: AgyMcpConfig
  public readonly limitFeed: AgyUsage
  public readonly sessionRemote: AcpRemote
  public readonly runsOwnCommands = runsOwnCommands
  private readonly signIn: AcpAuth
  private readonly appTools: AgyAppTools
  private readonly ledgers: PromptLedgers
  private readonly sessions: AcpSessions
  private readonly runDeps: AcpRunDeps
  private readonly handoffs: AcpHandoffs
  private readonly asides: AcpAsides
  private readonly crossAgents: AcpCrossAgents
  private readonly updater: AgyUpdater
  private readonly runs = new Set<AcpRun>()
  private readonly spentBySession = new Map<string, number>()
  private readonly probeDir: string
  private readonly windows: AgyWindows

  public constructor(private readonly deps: AntigravityEngineDeps) {
    const over = deps.overrides ?? {}
    const profile = over.profile ?? AGY_PROFILE_DEFAULTS
    const dir = join(deps.userData, 'antigravity')
    this.windows = new AgyWindows(join(dir, 'acp-windows.json'))
    this.probeDir = join(dir, 'acp-probe')
    const saveDir = (): string => join(dir, 'conversations')
    const table = deps.processTable ?? psProcessTable
    const platformName = deps.platformName ?? process.platform
    const clientInfo = { name: 'shanflow', version: deps.appVersion }
    const own: AgyOwnSessions = new AgyOwnSessions(join(dir, 'agy-own-sessions.json'), () => record.sessionIds())
    const record = new AcpRecordStore(saveDir, (id) => own.add(id))
    const cache = new HistoryCache()
    this.ledgers = new PromptLedgers(saveDir())
    const home = deps.env.HOME ?? homedir()
    const dataDir = (): string => agyDataDir(home, deps.env, this.devOverrides)
    const ownKey = (): AgyOwnKey => agyOwnKey(deps.env, dataDir())
    this.plugins = new AgyPlugins({ spawn: (argv, cwd) => this.spawn(argv, acpEnv(deps.env), cwd), marketplaces: () => agyMarketplaces(dataDir()), emptyDir: this.probeDir })
    const globalSkills = async (): Promise<EngineSkill[]> => (await Promise.all([agyGlobalSkills(dataDir()), agentsSkills(home)])).flat()
    this.mcp = new AgyMcpRoster(dataDir)
    this.mcpConfig = new AgyMcpConfig(dataDir)
    this.palette = new AcpPalette((cwd, quick) => this.plugins.skills(cwd, quick), globalSkills)
    const imports = new AgyImports({ dataDir, summaries: new AgySummaries(dataDir), own, record, ledgers: this.ledgers })
    this.records = new TurnRecords(saveDir)
    this.appTools = new AgyAppTools(deps.appTools)
    this.updater = new AgyUpdater({ spawn: (argv) => this.inProbeDir(argv), idleMs: over.updateIdleMs, updated: () => void this.signIn.check('restart') })
    this.signIn = new AcpAuth({
      locate: () => this.locate(),
      spawn: (path) => (argv, env, cwd) => this.updater.track((over.spawn ?? spawnAgy(path))(argv, env, cwd)),
      update: () => this.updater.update(),
      keepCurrent: () => this.updater.want(),
      env: deps.env,
      table,
      clientInfo,
      probeDir: this.probeDir,
      catalogFile: join(dir, 'acp-models.json'),
      email: () => agyAccountEmail(dataDir()),
      ownKey,
      ...over.auth
    })
    const observe = (id: string, u: SessionUpdate): void => {
      this.sessionRemote.heard(id, u)
      this.palette.observe(id, u)
    }
    const closed = (id: string): void => this.sessionRemote.closed(id)
    const mcpWait = new AgyMcpWait(dataDir, over.mcpWait)
    this.sessions = new AcpSessions({ spawn: (argv, env, cwd) => this.spawn(argv, env, cwd), env: deps.env, table, clientInfo, profile, record, cache, observe, closed, adopt: (cid) => imports.adopt(cid), tier: (plan) => this.signIn.planSeen(plan), mcpConfigStamp: () => agyMcpConfigStamp(dataDir()), mcpSettled: (agy, id) => mcpWait.settle(agy, id), ...over.sessions })
    const subAgents = new AgySubAgents(dataDir)
    this.runDeps = {
      sessions: this.sessions,
      ledgers: this.ledgers,
      records: this.records,
      record,
      cache,
      appTools: this.appTools,
      profile,
      where: { env: deps.env, platform: platformName, home },
      saveDir,
      spent: (sessionId, cid, turnTokens) => this.spend(sessionId, cid, turnTokens),
      settings: (p) => ({ model: agyWireModel(p.model), defaultModel: agyDefaultPick(this.signIn.models()), thoughtLevel: agyThoughtLevel(p.thinking) }),
      windows: this.windows,
      signedOut: () => this.signIn.signedOut(),
      userSettings: { needOwnKey: () => ownKey().required, runUnasked: () => runsCommandsUnasked(dataDir()) },
      live: (run, on) => void (on ? this.runs.add(run) : this.runs.delete(run)),
      side: (update, host) => this.palette.push(update, host),
      remoteReady: (sessionId) => this.sessionRemote.ready(sessionId),
      workflowAgents: new AgyWorkflowAgents(dataDir),
      subAgents,
      ...over.run
    }
    this.sessionRemote = new AcpRemote({ sessions: this.sessions, profile, liveRun: (id) => [...this.runs].find((r) => r.params.sessionId === id), openRequest: (facts) => openRequestOf(this.runDeps, facts), ...over.remote })
    const shared = { cache, record, ledgers: this.ledgers, records: this.records, saveDir }
    this.transcripts = new AcpTranscripts({ ...shared, answeredQuestions: deps.answeredQuestions, running: (cid) => this.running(cid), handoffs: () => this.handoffs, imports, subAgents })
    this.handoffs = new AcpHandoffs({ ...shared, history: async (id) => this.transcripts.items(id), imported: (cid) => imports.source(cid) })
    const oneShots = { spawn: this.spawn.bind(this), env: deps.env, table, clientInfo, profile, where: this.runDeps.where, ladder: over.sessions?.ladder, own: (id: string) => own.add(id) }
    this.asides = new AcpAsides({
      ...oneShots,
      facts: (p) => ({ cwd: p.cwd, dirs: workspacesOf(p).slice(1), settings: this.runDeps.settings(p) }),
      frame: (thread) => this.handoffs.frameOf(agyConversationId(thread), undefined),
      lend: (sessionId, thread, signal) => this.sessions.lend(sessionId, agyConversationId(thread), signal)
    })
    this.limitFeed = new AgyUsage({
      spawn: (argv) => this.inProbeDir(argv),
      history: deps.limitHistory && new WeeklyLimitHistory('antigravity', deps.limitHistory, agyPlanWeek)
    })
    this.signIn.onChange((a) => {
      if (a.state === 'signed-out') this.sessions.dropIdle('signed out')
    })
    this.crossAgents = new AcpCrossAgents(oneShots)
  }

  public startTurn(params: StartTurnParams): AgentRun {
    this.plugins.sent(params.cwd)
    if (params.resume !== undefined) this.handoffs.turnStarting(agyConversationId(params.resume))
    return new AcpRun(this.runDeps, params)
  }

  public preWarm(facts: WarmFacts): void {
    if (waitsForYes(this.deps.folderTrusted(facts.cwd))) return
    const request = (window = 0): Promise<OpenRequest> => unlessOwnCommands(workspacesOf(facts).filter((dir) => !this.deps.folderTrusted(dir)), () => openRequestOf(this.runDeps, facts, { window }))
    if (facts.resume === undefined) return this.sessions.warmNew(facts.sessionId, request)
    const cid = agyConversationId(facts.resume)
    this.sessions.warm(facts.sessionId, cid, () => request(this.records.latestUsage(cid)?.contextWindow))
  }

  public auth(recheck?: EngineRecheck): Promise<EngineAuth> {
    return this.signIn.check(recheck)
  }

  public onAuthChanged(listener: (auth: EngineAuth) => void): () => void { return this.signIn.onChange(listener) }

  public modelEntries(): Promise<SupportedModel[]> {
    return Promise.resolve(this.locate().kind === 'found' ? toSupportedModels(this.signIn.models(), (slug) => this.windows.of(slug)) : [])
  }

  public defaultModel(): ModelId | undefined { return toSupportedModels(this.signIn.models())[0]?.resolvedModel }

  public signInCommand(run: AgyTerminalRun = 'login'): PtyCommand | undefined {
    const env = acpEnv(this.deps.env)
    const located = this.locate()
    if (located.kind !== 'found') return run === 'login' ? { ...agySetupCommand(setupInputOf(this.deps.env, this.deps.platformName ?? process.platform, homedir())), env } : undefined
    if (run !== 'verify') return { file: located.path, args: run === 'login' ? ['acp', '--login'] : [], env }
    mkdirSync(this.probeDir, { recursive: true })
    return { file: located.path, args: ['-p', 'Reply with OK'], env, cwd: this.probeDir }
  }

  public driveSignInTerminal(run: AgyTerminalRun, term: SignInTerminal): void {
    if (run === 'mcp') return void typeMcp(term).then((outcome) => log.info(`mcp sign-in: ${outcome}`))
    if (run !== 'logout') return
    void typeSignOut(term, async () => (await this.signIn.check('restart')).state).then((outcome) => log.info(`sign out: typed /logout, ${outcome}`))
  }

  public askAside(sessionId: string, source: ResolvedAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | AsideError | null> {
    return this.asides.ask(sessionId, source, ask, stream)
  }

  public runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
    return this.crossAgents.runCrossAgent(spec, sink)
  }

  public seedCarry(frame: CarryText, cwd: string): Promise<CarriedConversation> {
    return Promise.resolve(this.handoffs.seedCarry(frame, cwd))
  }

  public stopBackgroundCommand(sessionId: string, taskId: string): boolean {
    return this.sessions.current(sessionId)?.background.stop(taskId) ?? false
  }

  public dropSession(sessionId: string): void {
    this.sessionRemote.forget(sessionId)
    this.palette.forget(sessionId)
    this.spentBySession.delete(sessionId)
    this.appTools.dropSession(sessionId)
    void this.sessions.drop(sessionId)
  }

  public dispose(): Promise<void> | undefined {
    this.sessionRemote.dispose()
    this.updater.dispose()
    const probe = this.signIn.dispose()
    const busy = this.sessions.active || this.runs.size > 0 || this.asides.active || this.crossAgents.active
    for (const run of [...this.runs]) run.kill()
    const gone = Promise.all([this.sessions.dispose(), this.asides.dispose(), this.crossAgents.dispose(), probe]).then(() => undefined, (err: unknown) => log.warn(`dispose: ${err instanceof Error ? err.message : String(err)}`))
    return busy || probe ? gone : undefined
  }

  private running(cid: string): boolean {
    return [...this.runs].some((r) => r.cid === cid)
  }

  private spend(sessionId: string, cid: string, turnTokens: number): number {
    const total = (this.spentBySession.get(sessionId) ?? this.records.spent(cid)) + turnTokens
    this.spentBySession.set(sessionId, total)
    return total
  }

  private get devOverrides(): boolean {
    return !this.deps.packaged || this.deps.env.E2E_HEADLESS === '1'
  }

  private locate(): AgyLocation {
    const { deps, devOverrides } = this
    return locateAgy({ setting: undefined, env: deps.env, devOverrides, platform: deps.platformName ?? process.platform, home: deps.env.HOME ?? homedir() }, deps.overrides?.exists)
  }

  private inProbeDir(argv: string[]): ReturnType<SpawnAgy> {
    mkdirSync(this.probeDir, { recursive: true })
    return this.spawn(argv, acpEnv(this.deps.env), this.probeDir)
  }

  private spawn(argv: string[], env: NodeJS.ProcessEnv, cwd: string): ReturnType<SpawnAgy> {
    const located = this.locate()
    if (located.kind === 'missing') throw new Error(`agy isn’t installed (${located.reason}).`)
    if (argv[0] === 'acp') this.updater.want()
    return this.updater.track((this.deps.overrides?.spawn ?? spawnAgy(located.path))(argv, env, cwd))
  }
}
