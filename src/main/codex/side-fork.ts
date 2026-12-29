// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexThreadId } from '@shared/codex'
import type { AsideLookup, AsideQuestion, PromptImage } from '@shared/protocol'
import { logger } from '../platform/logger'
import { lookupsOf } from './aside-lookups'
import { closeEphemeral, userMcpOff } from './cross-agent'
import { errorCode, errorText } from './errors'
import { threadUnknown } from './gone-thread'
import type { AsideAnswer, AsideStream, AsideUsage, CodexAsideSource } from '../ports'
import { ASIDE_SIDE_BOUNDARY, asideSideQuestion, cleanAside } from '../prompts/aside'
import type { ThreadAppTools } from './mcp/thread-app-tools'
import { threadConfig, userInput } from './options'
import { readLock } from './read-lock'
import { helperTrust } from './project-trust'
import { failClosedReply } from './server-requests'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ServerRequest } from './server/protocol/ServerRequest'
import type { JsonValue } from './server/protocol/serde_json/JsonValue'
import type { Thread } from './server/protocol/v2/Thread'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { ThreadTokenUsage } from './server/protocol/v2/ThreadTokenUsage'
import type { RpcConnection, ServerRequestReply } from './server/rpc'
import type { ThreadListener, ThreadRouter } from './thread-router'

const log = logger('codex/side-fork')

export interface SideForkDeps {
  rpc(): Promise<RpcConnection>
  router: Pick<ThreadRouter, 'attach' | 'forget'>
  appTools: Pick<ThreadAppTools, 'open'>
}

type Role = 'developer' | 'user' | 'assistant'

interface Side {
  id: string
  of: string
  effort?: Thread['reasoningEffort'] | undefined
  model?: string | undefined
}

interface TurnSpend {
  inputTotal: number
  cacheRead: number
  cacheWrite: number
  output: number
  promptTokens: number
  model?: string | undefined
}

const message =(role: Role, text: string, images: PromptImage[] = []): JsonValue => ({
  type: 'message',
  role,
  content: [
    { type: role === 'assistant' ? 'output_text' : 'input_text', text },
    ...images.map((i) => ({ type: 'input_image', image_url: `data:${i.mediaType};base64,${i.data}` }))
  ]
})

export class CodexSideFork {
  public constructor(private readonly deps: SideForkDeps) {}

  public async ask(sessionId: string, source: CodexAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null> {
    const { signal } = stream
    try {
      const rpc = await this.deps.rpc()
      const open = 'thread' in source ? await forkOf(rpc, source.thread, source.cwd) : freshIn(rpc, source.cwd)
      const tools = await this.deps.appTools.open(sessionId, { nextStepsOff: source.nextStepsOff })
      try {
        if (signal.aborted) return null
        return await this.askOn(rpc, await open(tools.config), ask, stream)
      } finally {
        tools.discard()
      }
    } catch (err) {
      if (!signal.aborted) log.warn(`[${sessionId.slice(0, 8)}] side fork failed (${errorCode(err)})`, errorText(err))
      return null
    }
  }

  private async askOn(rpc: RpcConnection, side: Side, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null> {
    const { signal } = stream
    const reply = new ForkReply(stream)
    const detach = this.deps.router.attach(side.id, reply)
    const cancel = (): void => reply.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    let running: string | undefined
    try {
      const { question, history } = asideSideQuestion(ask, 'codex')
      const items = [message('developer', ASIDE_SIDE_BOUNDARY), ...history.flatMap((x) => [message('user', x.question, x.images), message('assistant', x.response)])]
      await rpc.request('thread/inject_items', { threadId: side.id, items })
      if (signal.aborted) return null
      const effort = side.effort ? { effort: side.effort } : {}
      const input = userInput(question, ask.images)
      running = (await rpc.request('turn/start', { threadId: side.id, input, ...effort, summary: 'auto' })).turn.id
      const text = await reply.done
      const usage = reply.usage(running, side.model)
      if (usage) log.info(`aside on ${side.of}: ${usage.inputTotal} in (${usage.cacheRead} cached), ${usage.output} out`)
      return text === null ? null : answer(text, usage)
    } finally {
      signal.removeEventListener('abort', cancel)
      void closeEphemeral(rpc, side.id, reply.ended ? undefined : running).finally(() => {
        detach()
        this.deps.router.forget(side.id)
      })
    }
  }
}

type OpenSide = (tools: Record<string, JsonValue>) => Promise<Side>

const NO_WEB = { web_search: 'disabled' }

async function forkOf(rpc: RpcConnection, agentSessionId: string, cwd: string): Promise<OpenSide> {
  const fresh = freshIn(rpc, cwd)
  const thread = await threadOf(rpc, codexThreadId(agentSessionId))
  if (!thread) return fresh
  return (tools) =>
    forkThread(rpc, thread, tools).catch((err: unknown) => {
      if (threadUnknown(err, thread.path)) return fresh(tools)
      throw err
    })
}

async function threadOf(rpc: RpcConnection, threadId: string): Promise<Thread | undefined> {
  try {
    return (await rpc.request('thread/read', { threadId, includeTurns: false })).thread
  } catch (err) {
    if (threadUnknown(err)) return undefined
    throw err
  }
}

async function forkThread(rpc: RpcConnection, thread: Thread, tools: Record<string, JsonValue>): Promise<Side> {
  const lock = readLock()
  const { thread: fork, model } = await rpc.request('thread/fork', {
    threadId: thread.id,
    ephemeral: true,
    excludeTurns: true,
    ...(thread.model ? { model: thread.model } : {}),
    approvalPolicy: 'never',
    ...lock.sandbox,
    config: { ...threadConfig(thread.cwd, [], await helperTrust(rpc, thread.cwd)), ...lock.config, ...(await userMcpOff(rpc, thread.cwd)), ...tools }
  })
  return { id: fork.id, of: thread.id, effort: thread.reasoningEffort, model }
}

function freshIn(rpc: RpcConnection, cwd: string): OpenSide {
  const lock = readLock()
  return async (tools) => {
    const { thread, model } = await rpc.request('thread/start', {
      cwd,
      ephemeral: true,
      approvalPolicy: 'never',
      ...lock.sandbox,
      config: { ...threadConfig(cwd, [], await helperTrust(rpc, cwd)), ...lock.config, ...(await userMcpOff(rpc, cwd)), ...tools, ...NO_WEB }
    })
    return { id: thread.id, of: thread.id, model }
  }
}

function answer(text: string, usage: AsideUsage | undefined): AsideAnswer | null {
  const cleaned = cleanAside(text)
  return cleaned === null ? null : { text: cleaned, tokens: 0, ...(usage ? { usage } : {}) }
}

class ForkReply implements ThreadListener {
  public ended = false
  private readonly spends = new Map<string, TurnSpend>()
  private lastTotal: number | undefined
  private settle: (text: string | null) => void = () => undefined
  public readonly done = new Promise<string | null>((resolve) => (this.settle = resolve))
  private readonly messages: Array<{ text: string; final: boolean }> = []
  private streamedItem: string | undefined

  public constructor(private readonly out: { onDelta(text: string): void; onLookup(lookup: AsideLookup): void }) {}

  public cancel(): void {
    this.settle(null)
  }

  public onNotification(n: ServerNotification): void {
    switch (n.method) {
      case 'item/agentMessage/delta':
        return this.stream(n.params.itemId, n.params.delta)
      case 'item/started':
        return this.look(n.params.item, 'reading')
      case 'item/completed':
        if (n.params.item.type === 'agentMessage') this.messages.push({ text: n.params.item.text, final: n.params.item.phase === 'final_answer' })
        return this.look(n.params.item, 'done')
      case 'thread/tokenUsage/updated':
        return this.spent(n.params.turnId, n.params.tokenUsage)
      case 'model/rerouted':
        this.turn(n.params.turnId).model = n.params.toModel
        return
      case 'turn/completed':
        this.ended = true
        return this.settle(n.params.turn.status === 'completed' ? this.text() : null)
    }
  }

  public usage(turnId: string, opened: string | undefined): AsideUsage | undefined {
    const spend = this.spends.get(turnId)
    if (!spend?.inputTotal) return undefined
    const { model, ...tokens } = spend
    return { ...tokens, model: model ?? opened }
  }

  private turn(turnId: string): TurnSpend {
    const spend = this.spends.get(turnId) ?? { inputTotal: 0, cacheRead: 0, cacheWrite: 0, output: 0, promptTokens: 0 }
    this.spends.set(turnId, spend)
    return spend
  }

  private spent(turnId: string, { total, last }: ThreadTokenUsage): void {
    if (total.totalTokens === this.lastTotal) return
    this.lastTotal = total.totalTokens
    const spend = this.turn(turnId)
    spend.inputTotal += last.inputTokens
    spend.cacheRead += last.cachedInputTokens
    spend.output += last.outputTokens
    spend.promptTokens = Math.max(spend.promptTokens, last.inputTokens)
  }

  public onServerRequest(req: ServerRequest): Promise<ServerRequestReply> {
    return Promise.resolve(failClosedReply(req))
  }

  public onServerLost(): void {
    this.ended = true
    this.settle(null)
  }

  private stream(itemId: string, delta: string): void {
    if (!delta) return
    if (this.streamedItem !== undefined && this.streamedItem !== itemId) this.out.onDelta('\n\n')
    this.streamedItem = itemId
    this.out.onDelta(delta)
  }

  private look(item: ThreadItem, state: AsideLookup['state']): void {
    for (const lookup of lookupsOf(item, state)) this.out.onLookup(lookup)
  }

  private text(): string {
    const finals = this.messages.filter((m) => m.final)
    return (finals.length ? finals : this.messages).map((m) => m.text).join('\n\n')
  }
}
