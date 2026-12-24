// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../platform/logger'
import type { QuestionAnchor } from '../ports'
import { type ApprovalRequest, type ElicitationRequest, isMcpToolApproval, toApproval, toElicitation } from './approval-map'
import { approvalReply, elicitationReply, killReply } from './approval-replies'
import { autoReviewDenial } from './auto-review'
import type { CancelMode, RequestsHost, RequestsPort } from './features'
import { busApproval } from './mcp/bus-approval'
import { failClosedReply } from './server-requests'
import type { RequestId } from './server/protocol/RequestId'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ServerRequest } from './server/protocol/ServerRequest'
import type { ServerRequestReply } from './server/rpc'
import { toAgentQuestions, userInputReply, type UserInputRequest } from './user-input'

const log = logger('codex/run-requests')

type Routable = ApprovalRequest | UserInputRequest
type Ask = (signal: AbortSignal) => Promise<ServerRequestReply>
type DismissReason = 'turn-ended' | 'resolved' | 'error'

interface Pending {
  readonly req: Routable
  readonly controller: AbortController
  readonly resolve: (reply: ServerRequestReply) => void
  state: 'open' | 'stopped' | 'settled'
}

const ROUTABLE = new Set<string>([
  'item/commandExecution/requestApproval',
  'item/fileChange/requestApproval',
  'item/permissions/requestApproval',
  'mcpServer/elicitation/request',
  'item/tool/requestUserInput'
])
const isRoutable = (req: ServerRequest): req is Routable => ROUTABLE.has(req.method)

const SKIP: ServerRequestReply = { skip: true }

const nameOf = (req: ServerRequest): string => `${req.method} ${JSON.stringify(req.id)}`
const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class RunRequests implements RequestsPort {
  private readonly pending = new Map<string, Pending>()

  public constructor(private readonly host: RequestsHost) {}

  public handle(req: ServerRequest): Promise<ServerRequestReply> {
    if (!isRoutable(req)) return Promise.resolve(failClosedReply(req))
    if (!this.host.accepting()) {
      log.info(`${nameOf(req)}: the run no longer takes requests, failing closed`)
      return Promise.resolve(failClosedReply(req))
    }
    try {
      const bus = busApproval(req, this.host.rootThreadId())
      if (bus) return Promise.resolve(bus)
      const ask = this.askFor(req)
      return ask === undefined ? Promise.resolve(failClosedReply(req)) : this.open(req, ask)
    } catch (err) {
      log.error(`${nameOf(req)}: mapping failed (${errorText(err)}), failing closed`)
      return Promise.resolve(failClosedReply(req))
    }
  }

  public observe(n: ServerNotification): boolean {
    switch (n.method) {
      case 'serverRequest/resolved':
        this.resolved(n.params.requestId)
        return true
      case 'item/autoApprovalReview/completed':
        this.reviewed(n)
        return true
      case 'item/autoApprovalReview/started':
        log.debug(`auto-review ${n.params.reviewId} started`)
        return true
      default:
        return false
    }
  }

  public cancelAll(mode: CancelMode): void {
    for (const [key, entry] of [...this.pending]) {
      if (mode === 'stop') this.stop(entry)
      else this.end(key, entry, this.finalReply(mode, entry.req), 'turn-ended')
    }
  }

  public cancelThreads(threads: string[]): void {
    const subtree = new Set(threads)
    for (const entry of this.pending.values()) if (subtree.has(entry.req.params.threadId)) this.stop(entry)
  }

  private askFor(req: Routable): Ask | undefined {
    if (req.method === 'item/tool/requestUserInput') return this.askQuestion(req)
    if (req.method === 'mcpServer/elicitation/request' && !isMcpToolApproval(req.params)) return this.askElicitation(req)
    const mapped = toApproval(req, { cwd: this.host.cwd, rootThreadId: this.host.rootThreadId(), items: this.host.items })
    if (mapped === undefined) return undefined
    const anchor = this.anchor()
    return (signal) => this.host.requestPermission({ ...mapped, signal, anchor }).then((outcome) => approvalReply(req, outcome))
  }

  private askQuestion(req: UserInputRequest): Ask | undefined {
    const ask = this.host.askUserInput
    if (ask === undefined) {
      log.info(`${nameOf(req)}: no question gate on this run, declined`)
      return undefined
    }
    const p = req.params
    const anchor = { turnId: p.turnId, afterItemId: this.host.items.lastStarted(p.threadId, p.turnId) }
    return (signal) => ask(toAgentQuestions(p), p.itemId, signal, anchor).then((answers) => userInputReply(p, answers))
  }

  private askElicitation(req: ElicitationRequest): Ask | undefined {
    const elicit = this.host.elicit
    const asked = toElicitation(req)
    if (asked === undefined || elicit === undefined) return undefined
    return (signal) => elicit(asked, signal).then(elicitationReply)
  }

  private open(req: Routable, ask: Ask): Promise<ServerRequestReply> {
    const key = this.keyOf(req.id)
    return new Promise((resolve) => {
      const entry: Pending = { req, controller: new AbortController(), resolve, state: 'open' }
      this.pending.set(key, entry)
      void this.answer(key, entry, ask)
    })
  }

  private async answer(key: string, entry: Pending, ask: Ask): Promise<void> {
    try {
      const reply = await ask(entry.controller.signal)
      if (entry.state === 'open') this.settle(key, entry, reply)
    } catch (err) {
      log.error(`${nameOf(entry.req)}: the gate failed (${errorText(err)}), failing closed`)
      if (entry.state === 'open') this.end(key, entry, failClosedReply(entry.req), 'error')
    }
  }

  private resolved(requestId: RequestId): void {
    const key = this.keyOf(requestId)
    const entry = this.pending.get(key)
    if (entry !== undefined) this.end(key, entry, SKIP, 'resolved')
  }

  private reviewed(n: ServerNotification): void {
    const denial = autoReviewDenial(n, this.host.rootThreadId())
    if (denial === undefined) return
    if (!this.host.accepting()) {
      log.info(`auto-review ${denial.toolUseId} denial after the run stopped taking requests: no row`)
      return
    }
    this.host.emit({ type: 'permission.autodenied', sessionId: this.host.sessionId, denial })
    const anchor = this.anchor()
    if (anchor) this.host.onAutoDenied?.(denial, anchor)
  }

  private anchor(): QuestionAnchor | undefined {
    const root = this.host.rootThreadId()
    return root === undefined ? undefined : this.host.items.lastIn(root)
  }

  private finalReply(mode: Exclude<CancelMode, 'stop'>, req: Routable): ServerRequestReply {
    if (mode === 'lost' || !this.host.serverLive()) return SKIP
    return mode === 'kill' ? killReply(req) : failClosedReply(req)
  }

  private stop(entry: Pending): void {
    if (entry.state !== 'open') return
    entry.state = 'stopped'
    entry.controller.abort('turn-ended')
  }

  private end(key: string, entry: Pending, reply: ServerRequestReply, reason: DismissReason): void {
    const open = entry.state === 'open'
    this.settle(key, entry, reply)
    if (open) entry.controller.abort(reason)
  }

  private settle(key: string, entry: Pending, reply: ServerRequestReply): void {
    entry.state = 'settled'
    if (this.pending.get(key) === entry) this.pending.delete(key)
    entry.resolve(reply)
  }

  private keyOf(requestId: RequestId): string {
    return `${this.host.generation() ?? '-'}:${JSON.stringify(requestId)}`
  }
}
