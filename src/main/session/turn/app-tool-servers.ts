// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ApprovalFacts, ComputerCardFacts, PermissionMode, Session } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import { ENGINES } from '@shared/engines'
import type { AppToolServer, Ports } from '../../ports'
import { BROWSER_SERVER, COMPUTER_SERVER, TERMINAL_SERVER } from '../../app-mcp-names'
import { browserToolServer } from '../../browser/tools'
import { terminalHome } from '../../terminal/terminal-home'
import { terminalToolServer, type TerminalAsk, type TerminalToolDeps } from '../../terminal/tools'
import { ComputerUse, type ComputerAsk, type ComputerUseDeps } from '../../computer/computer-use'
import { computerToolServer } from '../../computer/tools'
import { scriptCard, siteCard, turnEnded, uploadCard, type SessionOf } from './browser-cards'
import { chromeServer } from './chrome-server'
import { diagramToolServer } from '../../app-mcp/diagram-server'
import { commandPrefix } from '../../command-prefix'
import { unknownShell } from '../../command-shell'
import { shellDanger } from '../../tool-danger'
import { crossSessionServer } from '../messaging/cross-session-tools'
import { workflowToolServer } from '../workflows/workflow-tool'
import { crossAgentToolServer } from '../cross-agent/cross-agent-tool'
import { readReplyToolServer } from '../lineage/read-reply-tool'
import { stopChildToolServer } from '../lineage/stop-child-tool'
import type { RunCallbackParts } from './run-callbacks'
import { ScheduleCoreRef } from '../schedule/schedule-core'
import { scheduleToolServer } from '../schedule/schedule-tools'
import { boardToolServer } from '../board/board-tools'
import { BoardWaits } from '../board/board-waits'
import { sessionMapToolServer } from '../session-map/map-tools'
import { codeReviewToolServer } from './code-review-tool'
import { nextStepToolServer } from './next-step-tool'
import { planToolServer } from './plan-tool'
import type { TurnConfigResolver } from './turn-config'

const NO_RECORDS = { list: () => [] }
import type { TurnGates, TurnSeams } from './turn-seams'

export function appToolServers(
  seams: Pick<TurnSeams, 'messaging' | 'gates' | 'schedules'> & Partial<Pick<TurnSeams, 'emit' | 'events' | 'stopTurn' | 'status' | 'board' | 'sessionMap'>>,
  ports: Pick<Ports, 'browser' | 'terminals' | 'bashRules' | 'sessionStore' | 'projectStore' | 'transcripts' | 'nestRecords'> &
    Partial<Pick<Ports, 'diagramValidator' | 'computer' | 'computerHost' | 'chromeExtension' | 'settings' | 'usage'>>,
  config: Pick<TurnConfigResolver, 'effectiveOptions' | 'onClaudeInChrome'>,
  agents: Pick<RunCallbackParts, 'crossAgents' | 'workflows'> = {}
): AppToolServer[] {
  const schedules = scheduleToolServer({
    core: seams.schedules ?? new ScheduleCoreRef(),
    gate: { open: (...args) => seams.gates.schedules.open(...args) },
    note: (sessionId, note) => seams.gates.note(sessionId, note),
    sessions: ports.sessionStore,
    projects: ports.projectStore,
    config
  })
  const replies = readReplyToolServer({ sessions: ports.sessionStore, transcripts: ports.transcripts, records: ports.nestRecords ?? NO_RECORDS })
  const stops = stopServer(seams, ports)
  const waits = seams.board && new BoardWaits(seams.board)
  seams.events?.on('turnEnded', (id) => waits?.endTurn(id))
  seams.events?.on('runDetached', (id) => waits?.endTurn(id))
  const own = [
    schedules,
    nextStepToolServer(waits),
    planToolServer(),
    ...(agents.crossAgents ? [crossAgentToolServer(agents.crossAgents)] : []),
    replies,
    codeReviewToolServer(),
    ...(stops ? [stops] : []),
    ...(agents.workflows ? [workflowToolServer(agents.workflows)] : [])
  ]
  const bus = own.reduce(joinServers, crossSessionServer(seams.messaging))
  const session: SessionOf = (id) => ports.sessionStore.getSession(id)
  const isReview = (id: string): boolean => session(id)?.readOnly === 'review'
  const modeOf = (id: string) => {
    const s = session(id)
    return s && config.effectiveOptions(s).permissionMode
  }
  const engineOf = (id: string) => {
    const s = session(id)
    return s ? sessionEngine(s) : 'claude'
  }
  const browser =
    ports.browser &&
    browserToolServer(ports.browser, {
      engineOf,
      modeOf,
      looksFreely: (id) => !!session(id)?.looksFreely,
      askSite: siteCard(seams.gates, session),
      askScript: scriptCard(seams.gates, session),
      askUpload: uploadCard(seams.gates, session)
    })
  const terminals =
    ports.terminals &&
    terminalToolServer(ports.terminals, {
      modeOf,
      isReview,
      projectOf: (id) => session(id)?.projectPath,
      rootOf: (id) => terminalHome(ports.sessionStore, id)?.cwd,
      askTerminal: terminalCard(seams.gates, session),
      rules: ports.bashRules
    })
  if (terminals && process.env.E2E_HEADLESS === '1') (globalThis as { __e2eTerminalTools?: AppToolServer }).__e2eTerminalTools = terminals
  const diagram = ports.diagramValidator && diagramToolServer(ports.diagramValidator)
  const titleOf = (id: string): string => session(id)?.title ?? 'another conversation'
  const computer = computerServer(seams, ports, { titleOf, engineOf, modeOf, isReview })
  const chrome = chromeServer(seams, ports, config, { titleOf, modeOf })
  const board = seams.board && boardToolServer({ core: seams.board, waits, sessions: ports.sessionStore })
  const onRead = (id: string): void => seams.messaging.guidelines?.saw(id)
  const sessionMap = seams.sessionMap && sessionMapToolServer({ core: seams.sessionMap, sessions: ports.sessionStore, modeOf, isReview, onRead })
  return [bus, ...[browser, terminals, diagram, computer, chrome, board, sessionMap].filter((server): server is AppToolServer => !!server)]
}

function computerServer(
  seams: Parameters<typeof appToolServers>[0],
  ports: Parameters<typeof appToolServers>[1],
  sessions: ComputerUseDeps['sessions']
): AppToolServer | undefined {
  const { computer, computerHost, settings } = ports
  const { emit, events, stopTurn } = seams
  if (!computer || !computerHost || !settings || !emit || !events || !stopTurn) return undefined
  const use = new ComputerUse({
    desktop: computer,
    host: computerHost,
    settings,
    sessions,
    ask: computerCard(seams.gates, (id) => ports.sessionStore.getSession(id)),
    stopTurn: (id) => void stopTurn(id),
    emit,
    usage: ports.usage
  })
  events.on('turnEnded', (id) => use.release(id))
  events.on('stopRequested', (id) => use.release(id))
  events.on('sessionStatus', (id, status) => {
    if (status === 'idle' || status === 'stopped' || status === 'error') use.release(id)
  })
  events.on('runDetached', (id) => use.forget(id))
  return computerToolServer(use)
}

function joinServers(first: AppToolServer, second: AppToolServer): AppToolServer {
  const owned = new Set(second.tools.map((t) => t.name))
  return {
    ...first,
    tools: [...first.tools, ...second.tools],
    call: (origin, tool, args, signal) => (owned.has(tool) ? second : first).call(origin, tool, args, signal)
  }
}

function terminalReach({ input }: TerminalAsk): ApprovalFacts {
  if (typeof input.command !== 'string') return { canTurn: false, canSession: false }
  const shell = unknownShell()
  const prefix = commandPrefix(input.command, shell)
  return { ...(shell ? { shell } : {}), ...(prefix ? { commandPrefix: prefix } : {}) }
}

function terminalCard(gates: TurnGates, sessionOf: SessionOf): TerminalToolDeps['askTerminal'] {
  return async (sessionId, ask, signal) => {
    const danger = shellDanger(String(ask.input.command ?? ask.input.text ?? ''), unknownShell())
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${TERMINAL_SERVER}__${ask.tool}`,
      input: ask.input,
      ...(danger ? { danger } : {}),
      signal: turnEnded(signal),
      approval: {
        approvalKind: 'terminal',
        summary: ask.summary,
        detail: ask.detail,
        ...(ask.reason ? { reason: ask.reason } : {}),
        ...terminalReach(ask)
      }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

function computerCard(gates: TurnGates, sessionOf: SessionOf): ComputerUseDeps['ask'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${COMPUTER_SERVER}__${ask.tool}`,
      input: ask.kind === 'computerApps' ? { apps: ask.apps.map((a) => a.name) } : {},
      signal: turnEnded(signal),
      approval: { approvalKind: ask.kind, ...computerFacts(ask), canTurn: false, canSession: ask.kind !== 'computerAccess' }
    })
    if (outcome.turnedOff) return 'turn-off'
    return outcome.decision === 'allow' ? 'allow' : 'deny'
  }
}

function computerFacts(ask: ComputerAsk): { summary: string; detail: string; computer: ComputerCardFacts } {
  switch (ask.kind) {
    case 'computerEnable':
      return { summary: ENGINES[ask.engine].name, detail: '', computer: {} }
    case 'computerAccess':
      return { summary: ask.missing.join(', '), detail: '', computer: { missing: ask.missing } }
    case 'computerApps':
      return { summary: ask.apps.map((a) => a.name).join(', '), detail: ask.apps.map((a) => a.id).join('\n'), computer: { apps: ask.apps } }
  }
}

function stopServer(seams: Partial<Pick<TurnSeams, 'stopTurn' | 'status'>>, ports: Pick<Ports, 'sessionStore'>): AppToolServer | undefined {
  const { stopTurn, status } = seams
  if (!stopTurn || !status) return undefined
  return stopChildToolServer({ sessions: ports.sessionStore, running: (id) => status.isRunning(id), stop: stopTurn })
}
