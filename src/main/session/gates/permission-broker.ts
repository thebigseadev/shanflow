// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isDenyDecision, type AgentEvent, type PermissionDecision, type PermissionRequest } from '@shared/protocol'
import type { PermissionOutcome, PolicyStore, SessionStore, SettledCardEntry } from '../../ports'
import { RepoCheck } from '../../nested-repo'
import { allowedLater } from '../../transcript'
import type { StatusFacts } from '../status/status-authority'
import { logger } from '../../platform/logger'
import { PendingGate, type GateExpiry } from './pending-gate'
import { HeldCards, type HeldAnswer } from './held-cards'
import { DISMISSED, HELD, TIMED_OUT, expiredLabel, isAutoAllowable, outcomeFor, validated, type PermissionRequestArgs } from './permission-decision'
import { SANDBOX_NETWORK } from './claude-card'
import { CardGrants, EDIT_TOOLS, isNameEnough } from './card-grants'
import { settledCardEntry, type CardEnd } from './settled-card'
import type { RedCard } from './red-card'
import { CardChecks } from './card-checks'

const plog = logger('permission-broker')

const grantKey = (toolName: string, input: unknown): string => `${toolName}\n${JSON.stringify(input)}`

function addTo(sets: Map<string, Set<string>>, sessionId: string, key: string): void {
  sets.set(sessionId, (sets.get(sessionId) ?? new Set<string>()).add(key))
}

function takeFrom(sets: Map<string, Set<string>>, sessionId: string, key: string): boolean {
  const set = sets.get(sessionId)
  if (!set?.delete(key)) return false
  if (set.size === 0) sets.delete(sessionId)
  return true
}

interface PermissionMeta {
  toolName: string
  toolUseId?: string
  planText?: string
  request: PermissionRequest
  red?: RedCard | undefined
  settled: (end: CardEnd) => void
}

export interface PermissionBrokerOptions {
  expiry?: GateExpiry | undefined
  acceptEdits?: ((sessionId: string) => void) | undefined
  inClaudeAsk?: ((sessionId: string) => boolean) | undefined
  record?: ((sessionId: string, entry: SettledCardEntry) => void) | undefined
}

export interface PlanGateResolution {
  sessionId: string
  toolUseId: string
  plan: string
  held?: true | undefined
}

export class PermissionBroker {
  private gate: PendingGate<PermissionOutcome, PermissionMeta>
  private readonly held: HeldCards<PermissionMeta>
  private readonly granted = new Map<string, Set<string>>()
  private readonly planGates = new Map<string, Set<string>>()
  public readonly grants = new CardGrants()
  private readonly acceptEdits: (sessionId: string) => void
  private readonly inClaudeAsk: (sessionId: string) => boolean
  private readonly checks: CardChecks

  public constructor(
    private emit: (event: AgentEvent) => void,
    private status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    private policies: Pick<PolicyStore, 'findPolicy'>,
    private sessions: Pick<SessionStore, 'getSession'>,
    private readonly opts: PermissionBrokerOptions = {}
  ) {
    const { expiry } = opts
    this.acceptEdits = opts.acceptEdits ?? (() => {})
    this.inClaudeAsk = opts.inClaudeAsk ?? (() => false)
    this.checks = new CardChecks(sessions, this.inClaudeAsk)
    this.gate = new PendingGate<PermissionOutcome, PermissionMeta>(
      emit,
      { decision: 'deny', classification: 'user_reject' },
      {
        deadlines: expiry?.deadlines,
        expired: TIMED_OUT,
        onExpire: (p, requestId, immediate) => {
          plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: nobody answered, denied`)
          this.status.gateSettled(p.sessionId, requestId)
          expiry?.noteExpired(p.sessionId, 'permission', expiredLabel(p.meta.request), immediate)
        }
      }
    )
    this.held = new HeldCards(emit, status, (meta) => meta.settled({ kind: 'cancelled' }))
  }

  public async request(args: PermissionRequestArgs): Promise<PermissionOutcome> {
    if (args.kind === 'plan' && args.toolUseId) addTo(this.planGates, args.sessionId, args.toolUseId)
    const repos = new RepoCheck()
    let card = this.checks.judge(args, repos)
    if (repos.waits) {
      const ended = this.checks.endedBy(await this.checks.read(args, repos))
      if (ended) return ended
      card = this.checks.judge(args, repos)
    }
    const { request, red } = card
    const auto = args.foreign ? undefined : (this.autoOutcome(args) ?? this.fromGrants(args, request, red))
    if (auto) return auto
    if (args.signal?.aborted) {
      plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: dismissed before it opened`)
      return DISMISSED
    }

    const { id } = request
    plog.info(
      `[${args.sessionId.slice(0, 8)}] permission request: ${args.toolName}${args.agentId ? ` (subagent ${args.agentId})` : ''}${args.danger ? ` [${args.danger}]` : ''}`
    )
    return new Promise<PermissionOutcome>((resolve) => {
      const opened = this.gate.register(id, {
        resolve,
        sessionId: args.sessionId,
        meta: {
          toolName: args.toolName,
          ...(args.toolUseId !== undefined ? { toolUseId: args.toolUseId } : {}),
          ...(args.kind === 'plan' && typeof args.input.plan === 'string' ? { planText: args.input.plan } : {}),
          request,
          red,
          settled: this.recorder(args, request)
        }
      })
      if (!opened) return
      this.emit({ type: 'permission.request', sessionId: args.sessionId, request })
      this.status.gateOpened(args.sessionId, id, args.kind === 'plan' ? 'plan' : 'permission')
      if (!args.signal) return
      this.gate.dismissOnAbort(args.signal, id, DISMISSED, (p, reason) => {
        plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: dismissed (${reason})`)
        this.status.gateSettled(args.sessionId, id)
        p.meta.settled({ kind: 'cancelled', reason })
      })
    })
  }

  private recorder({ sessionId, anchor }: PermissionRequestArgs, request: PermissionRequest): PermissionMeta['settled'] {
    return (end) => anchor && this.opts.record?.(sessionId, settledCardEntry(request, end, anchor))
  }

  private autoOutcome(args: PermissionRequestArgs): PermissionOutcome | undefined {
    const plain = isAutoAllowable(args)
    if (!plain && args.approval?.approvalKind !== 'subAgent') return undefined
    const saved = plain && !this.isReview(args.sessionId) && args.toolName !== SANDBOX_NETWORK
    const policy = saved ? this.policies.findPolicy(args.projectPath, args.toolName) : undefined
    if (policy && (policy.decision === 'deny' || isNameEnough(args.toolName))) {
      plog.debug(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: policy ${policy.decision} (auto)`)
      return policy.decision === 'allow'
        ? { decision: 'allow', classification: 'user_permanent' }
        : outcomeFor('deny', false)
    }
    if (!takeFrom(this.granted, args.sessionId, grantKey(args.toolName, args.input))) return undefined
    plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: allowed earlier while held (auto)`)
    return outcomeFor('allow-once', false)
  }

  private fromGrants(args: PermissionRequestArgs, request: PermissionRequest, red: RedCard | undefined): PermissionOutcome | undefined {
    if (args.kind === 'plan' || args.approval?.approvalKind === 'browserSite') return undefined
    const covered = red
      ? red.coveredBy.some((key) => this.grants.allowsRed(args.sessionId, key))
      : this.grants.allows(args.sessionId, request)
    if (!covered) return undefined
    plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: allowed by an earlier card (auto)`)
    return outcomeFor('allow-once', args.approval !== undefined)
  }

  public answer(requestId: string, decision: PermissionDecision): string | undefined {
    const p = this.gate.take(requestId)
    if (!p) return undefined
    const { request, red } = p.meta
    const valid = validated(decision, request)
    const downgraded = valid === decision ? '' : ` (not offered: ${decision})`
    plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: ${valid}${downgraded}`)

    this.keep(p.sessionId, valid, request, red)
    if (isDenyDecision(valid)) p.meta.settled({ kind: 'denied' })
    this.status.gateSettled(p.sessionId, requestId)
    p.resolve(outcomeFor(valid, request.approvalKind !== undefined, request.approvalKind === 'browserSite'))
    this.told(p.sessionId, requestId, valid)
    return p.sessionId
  }

  private keep(sessionId: string, decision: PermissionDecision, request: PermissionRequest, red?: RedCard): void {
    if (red) {
      if (decision !== 'allow-session' || red.grant === undefined) return
      this.grants.grantRed(sessionId, red.grant)
      if (red.facts.switchesToAcceptEdits && this.inClaudeAsk(sessionId)) this.acceptEdits(sessionId)
      return
    }
    if (request.approvalKind === 'browserSite') return
    if (decision === 'allow-all-commands') this.grants.grantAllCommands(sessionId, request)
    if (decision === 'allow-turn') this.grants.grant(sessionId, 'turn', request)
    if (decision !== 'allow-session') return
    const edit = EDIT_TOOLS.has(request.toolName)
    this.grants.grant(sessionId, edit ? 'turn' : 'session', request)
    if (edit && request.approvalKind === undefined) this.acceptEdits(sessionId)
  }

  public hold(sessionId: string): boolean {
    const held = this.held.hold(this.gate, sessionId, (meta) => ({ meta, answer: HELD }))
    if (held) plog.info(`[${sessionId.slice(0, 8)}] permission held (${held}) — card stays open`)
    return held > 0
  }

  public hasHeld(sessionId: string): boolean {
    return this.held.has(sessionId)
  }

  public dropHeld(sessionId: string): void {
    this.held.drop(sessionId)
  }

  public answerHeld(requestId: string, decision: PermissionDecision): HeldAnswer | undefined {
    const h = this.held.take(requestId)
    if (!h) return undefined
    const valid = validated(decision, h.meta.request)
    plog.info(`[${h.sessionId.slice(0, 8)}] ${h.meta.toolName}: held → ${valid}`)
    this.told(h.sessionId, requestId, valid)
    if (isDenyDecision(valid)) {
      h.meta.settled({ kind: 'denied' })
      return undefined
    }
    this.keep(h.sessionId, valid, h.meta.request, h.meta.red)
    addTo(this.granted, h.sessionId, grantKey(h.meta.toolName, h.meta.request.input))
    const asksAgain = h.meta.red !== undefined && valid !== 'allow-session'
    return { sessionId: h.sessionId, prompt: allowedLater(expiredLabel(h.meta.request), asksAgain) }
  }

  private told(sessionId: string, requestId: string, decision: PermissionDecision): void {
    this.emit({ type: 'gate.answered', sessionId, requestId, answer: { kind: 'permission', decision } })
  }

  private isReview(sessionId: string): boolean {
    return this.sessions.getSession(sessionId)?.readOnly === 'review'
  }

  public sessionOf(requestId: string): string | undefined {
    return this.gate.sessionOf(requestId) ?? this.held.sessionOf(requestId)
  }

  public requestOf(requestId: string): PermissionRequest | undefined {
    return (this.gate.metaOf(requestId) ?? this.held.metaOf(requestId))?.request
  }

  public openRequests(sessionId: string): PermissionRequest[] {
    return this.gate.openFor(sessionId).map((g) => g.meta.request)
  }

  public answerPlan(requestId: string, allow: boolean): PlanGateResolution | undefined {
    const p = this.gate.take(requestId)
    if (!p) return this.answerHeldPlan(requestId, allow)
    plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: plan ${allow ? 'approve' : 'keep-planning'}`)
    this.status.gateSettled(p.sessionId, requestId)
    p.resolve(outcomeFor(allow ? 'allow-once' : 'deny', false))
    return { sessionId: p.sessionId, toolUseId: p.meta.toolUseId ?? '', plan: p.meta.planText ?? '' }
  }

  private answerHeldPlan(requestId: string, allow: boolean): PlanGateResolution | undefined {
    const h = this.held.take(requestId)
    if (!h) return undefined
    plog.info(`[${h.sessionId.slice(0, 8)}] ${h.meta.toolName}: held plan ${allow ? 'approve' : 'keep-planning'}`)
    return { sessionId: h.sessionId, toolUseId: h.meta.toolUseId ?? '', plan: h.meta.planText ?? '', held: true }
  }

  public consumePlanGate(sessionId: string, toolUseId: string): boolean {
    return takeFrom(this.planGates, sessionId, toolUseId)
  }

  public has(sessionId: string): boolean {
    return this.gate.has(sessionId)
  }

  public cancel(sessionId: string): void {
    this.checks.stop(sessionId)
    this.granted.delete(sessionId)
    this.planGates.delete(sessionId)
    this.gate.cancel(sessionId, (p, requestId) => {
      plog.warn(`[${sessionId.slice(0, 8)}] permission gate cancelled (fail-closed deny): ${p.meta.toolName}`)
      this.status.gateSettled(sessionId, requestId)
      p.meta.settled({ kind: 'cancelled' })
    })
  }
}
