// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { agyConversationId } from '@shared/antigravity'
import type { AgentEvent, PermissionMode } from '@shared/protocol'
import type { Logger } from '../../platform/logger'
import type { RemoteOpenFacts, StartTurnParams } from '../../ports'
import { BOARD_SERVER, BROWSER_SERVER, CODEX_BUS_SERVER, SESSION_MAP_SERVER } from '../../app-mcp-names'
import { AGY_BROWSER_GUIDANCE, AGY_OWN_BROWSER_GUIDANCE } from '../../prompts/browser-guidance'
import { NEW_CONVERSATION_NOTE } from '../../prompts/new-conversation'
import { NEXT_STEP_GUIDANCE } from '../../prompts/next-step-guidance'
import { AGY_AGENTS_GUIDANCE } from '../../prompts/agents-guidance'
import { AGY_OTHER_SESSIONS_GUIDANCE } from '../../prompts/nested-sessions-guidance'
import { AGY_PLAN_GUIDANCE } from '../../prompts/plan-guidance'
import { agyReviewGuidance } from '../../prompts/antigravity-review'
import { AGY_BOARD_GUIDANCE } from '../../prompts/board-guidance'
import { AGY_SESSION_MAP_GUIDANCE, SESSION_MAP_ADVICE } from '../../prompts/session-map-guidance'
import { mediaCopier } from '../images'
import { folderGone } from '../folder-gone'
import { renewedLineId, type LedgerEntry } from '../item-ids'
import type { PromptLedger } from '../ledger'
import type { McpServerSpec } from '../step-types'
import { newAcpCid, workspacesOf, type RunKind } from '../conversation'
import { AcpNormalizer } from './normalize'
import { PhaseClock } from './phase-clock'
import type { AcpRunDeps, Live } from './run-deps'
import { AcpCommands } from './run-commands'
import { AcpPipeline } from './run-pipeline'
import { AcpSubAgents } from './run-subagents'
import { AcpWorkflows, WORKFLOW_POLL_MS } from './run-workflows'
import { AGY_COMPACT_ENV, agyStartLimit } from './compact'
import type { AcpSession, OpenRequest } from './sessions'
import { settled } from './sessions-support'
import { AcpStop } from './stop'
import type { SideUpdate } from './updates'

export const turnClock = (log: Logger): PhaseClock => new PhaseClock('turn', log)

export async function openSession(deps: AcpRunDeps, params: StartTurnParams, run: { cid: string; signal: AbortSignal; clock: PhaseClock; window: number }): Promise<AcpSession> {
  const gone = folderGone(params.cwd)
  if (gone) {
    void deps.sessions.drop(params.sessionId, 'folder gone')
    throw gone
  }
  await deps.remoteReady?.(params.sessionId)
  const session = await deps.sessions.open(params.sessionId, run.cid, await openRequestOf(deps, params, { signal: run.signal, window: run.window, mark: (p) => run.clock.mark(p) }))
  if (session.mcpSettled) {
    await settled(session.mcpSettled, run.signal)
    run.clock.mark('MCP servers settled')
  }
  return session
}

export const runCid = (deps: Pick<AcpRunDeps, 'sessions'>, params: StartTurnParams): string =>
  params.resume === undefined ? (deps.sessions.claimNew(params.sessionId) ?? newAcpCid()) : agyConversationId(params.resume)

export function unaskedMark(deps: Pick<AcpRunDeps, 'userSettings'>, params: StartTurnParams, kind: RunKind, ledger: PromptLedger): { commandsUnasked?: PermissionMode; folderNotAdded?: true } {
  if (kind === 'add-dir') return { folderNotAdded: true }
  const { permissionMode, wake, attach } = params
  if (kind !== 'turn' || wake || attach || permissionMode === 'bypass') return {}
  if (!deps.userSettings?.runUnasked() || ledger.entries().some((e) => e.commandsUnasked)) return {}
  return { commandsUnasked: permissionMode }
}

export function sayRenewed({ session }: Live, entry: LedgerEntry, emit: (itemId: string) => void): string | undefined {
  if (!session.meta.renewed) return undefined
  entry.renewed = true
  session.saveMeta({ renewed: undefined })
  emit(renewedLineId(entry.anchor))
  return NEW_CONVERSATION_NOTE
}

export type OpenFacts = Omit<RemoteOpenFacts, 'resume' | 'permissionMode'>

export async function openRequestOf(deps: Pick<AcpRunDeps, 'appTools' | 'where' | 'settings' | 'windows'>, params: OpenFacts, at: { signal?: AbortSignal; window?: number; mark?: OpenRequest['mark'] } = {}): Promise<OpenRequest> {
  const specs = await deps.appTools.servers(params.sessionId, params)
  const settings = deps.settings(params)
  const ownVar = params.compactAt === undefined && deps.where.env[AGY_COMPACT_ENV] !== undefined
  const compactAt = ownVar ? undefined : agyStartLimit(params.compactAt, at.window || deps.windows.of(settings.model))
  const serves = (server: string): boolean => specs.some((s) => s.name === server)
  const guidance = [
    AGY_PLAN_GUIDANCE,
    ...(params.review ? [agyReviewGuidance()] : []),
    ...(serves(CODEX_BUS_SERVER) ? [AGY_OTHER_SESSIONS_GUIDANCE, AGY_AGENTS_GUIDANCE] : []),
    ...(params.nextStepsOff === true ? [] : [NEXT_STEP_GUIDANCE]),
    ...browserGuidance(specs, params.chromeExtension === true),
    ...(serves(BOARD_SERVER) ? [AGY_BOARD_GUIDANCE] : []),
    ...(serves(SESSION_MAP_SERVER) ? [AGY_SESSION_MAP_GUIDANCE] : []),
    ...(params.forkedFolderNote ? [params.forkedFolderNote] : [])
  ].join('\n\n')
  const mapAdvice = serves(SESSION_MAP_SERVER) && params.sessionMap === 'advised' ? SESSION_MAP_ADVICE : undefined
  return { cwd: params.cwd, dirs: workspacesOf(params).slice(1), specs, where: deps.where, settings, signal: at.signal, compactAt, compactDefault: params.compactAt === undefined, guidance, mapAdvice, mark: at.mark }
}

function browserGuidance(specs: McpServerSpec[], ownBrowser: boolean): string[] {
  if (ownBrowser) return [AGY_OWN_BROWSER_GUIDANCE]
  return specs.some((s) => s.name === BROWSER_SERVER) ? [AGY_BROWSER_GUIDANCE] : []
}

export interface LiveHost {
  readonly deps: AcpRunDeps
  readonly sessionId: string
  readonly turnId: string
  readonly cwd: string
  readonly ended: Promise<void>
  mode(): PermissionMode
  readonly normalizer: AcpNormalizer
  readonly clock: PhaseClock
  cid(): string
  emit(e: AgentEvent): void
  heard(): void
  side(update: SideUpdate): void
  running(): boolean
  forceEnd(): void
}

export function newLive(host: LiveHost, session: AcpSession): Live {
  const { deps, normalizer } = host
  const { sessionId: appId, turnId, cwd } = host
  const polled = { sessionId: appId, pollMs: deps.workflowPollMs ?? WORKFLOW_POLL_MS, agyId: () => session.acpSessionId, emit: (e: AgentEvent) => host.emit(e) }
  const workflows = new AcpWorkflows({ ...polled, agents: deps.workflowAgents })
  const subAgents = new AcpSubAgents({ ...polled, turnId, cwd, agents: deps.subAgents, linked: (callId, answer) => pipeline.answered(callId, answer), cutShort: (callId, status) => pipeline.cutShort(callId, status) })
  const pipeline: AcpPipeline = new AcpPipeline({
    cid: () => host.cid(),
    nextIndex: session.meta.nextIndex,
    toolNames: session.profile.toolNames,
    normalizer,
    cache: deps.cache,
    record: deps.record,
    saveDir: deps.saveDir,
    emit: (e) => {
      host.heard()
      if (e.type === 'assistant.delta') host.clock.mark('first word')
      else if (e.type === 'thinking.delta') host.clock.mark('first thought')
      else if (e.type === 'action.started') host.clock.mark('first tool')
      host.emit(e)
      if (e.type === 'action.updated' && e.status !== 'running' && host.running()) host.emit({ type: 'api.requesting', sessionId: e.sessionId })
    },
    side: (u) => host.side(u),
    commands: new AcpCommands({ sessionId: host.sessionId, emit: (e) => host.emit(e), mode: () => host.mode(), background: session.background }),
    workflows,
    subAgents
  })
  const steps = session.takeSteps()
  if (steps && !deps.cache.get(host.cid())) deps.cache.seed(host.cid(), steps)
  deps.cache.opened(host.cid())
  const { acpSessionId: sessionId, conn, process } = session
  const stopper = new AcpStop({
    sessionId,
    conn,
    process,
    mcpCommands: session.mcpCommands,
    ended: host.ended,
    forceEnd: () => host.forceEnd(),
    onCancel: () => session.background.close(),
    timings: deps.timings,
    kill: deps.kill
  })
  return { session, pipeline, stopper, workflows, subAgents }
}

export interface NormalizerHost {
  readonly deps: AcpRunDeps
  readonly params: StartTurnParams
  readonly turnId: string
  readonly ledger: PromptLedger
  cid(): string
}

export function newNormalizer({ deps, params, turnId, ledger, cid }: NormalizerHost): AcpNormalizer {
  return new AcpNormalizer({
    sessionId: params.sessionId,
    turnId,
    cwd: params.cwd,
    commit: () => ledger.commit(),
    media: mediaCopier(deps.saveDir, cid),
    autoCompactRatio: deps.profile.autoCompactRatio,
    compactAt: params.compactAt
  })
}
