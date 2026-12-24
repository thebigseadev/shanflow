// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { AgentEvent } from '@shared/protocol'
import type { PushPromptParams, SteerStopVerdict } from '../types'

export interface LiveSteer {
  clientMsgId: string
  uuid: string
  tid: string
  text: string
  images: PushPromptParams['images']
  message: SDKUserMessage
}

export type CancelSteer = (uuid: string) => Promise<boolean>

export interface FoldedSteer {
  clientMsgId: string
  uuid: string
}

export const steerFolded = (sessionId: string, f: FoldedSteer): AgentEvent => ({
  type: 'steer.folded',
  sessionId,
  clientMsgId: f.clientMsgId,
  promptId: f.uuid
})

export interface SteerEntry {
  readonly uuid: string
  readonly message: SDKUserMessage
  readonly params: PushPromptParams
  readonly tid: string
  readonly followsTurn: boolean
  state: 'sent' | 'withdrawing' | 'taken'
  started: boolean
  folded: boolean
  withdrawal?: Promise<boolean> | undefined
}

export class SteerRegistry {
  private readonly entries: SteerEntry[] = []

  public add(steer: Pick<SteerEntry, 'uuid' | 'message' | 'params' | 'tid' | 'followsTurn'>): void {
    this.entries.push({ ...steer, state: 'sent', started: false, folded: false })
  }

  public delete(entry: SteerEntry): void {
    const i = this.entries.indexOf(entry)
    if (i >= 0) this.entries.splice(i, 1)
  }

  public dropTid(tid: string): void {
    for (const e of this.entries.filter((e) => e.tid === tid)) this.delete(e)
  }

  public byMessage(message: SDKUserMessage): SteerEntry | undefined {
    return this.entries.find((e) => e.message === message)
  }

  public byUuid(uuid: string): SteerEntry | undefined {
    return this.entries.find((e) => e.uuid === uuid)
  }

  public byClient(clientMsgId: string): SteerEntry | undefined {
    return this.entries.filter((e) => e.params.clientMsgId === clientMsgId).at(-1)
  }

  public steerForTid(tid: string): SteerEntry | undefined {
    return this.entries.find((e) => e.tid === tid && e.params.clientMsgId !== undefined)
  }

  public queuedUuid(tid: string): string | undefined {
    return this.entries.find((e) => e.tid === tid && !e.started)?.uuid
  }

  public claimFold(entry: SteerEntry | undefined): FoldedSteer | undefined {
    const clientMsgId = entry?.params.clientMsgId
    if (!entry || clientMsgId === undefined || entry.folded) return undefined
    entry.folded = true
    return { clientMsgId, uuid: entry.uuid }
  }

  public live(): LiveSteer[] {
    return this.entries.flatMap((e) => {
      const clientMsgId = e.params.clientMsgId
      if (clientMsgId === undefined || e.state === 'taken') return []
      const { uuid, tid, message, params } = e
      return [{ clientMsgId, uuid, tid, text: params.prompt, images: params.images, message }]
    })
  }

  public takeUnread(): SteerStopVerdict[] {
    return this.entries.flatMap((e) => {
      const { clientMsgId, prompt, images } = e.params
      const read = e.started || e.folded
      if (clientMsgId === undefined || !e.followsTurn || read || e.state === 'taken') return []
      e.state = 'taken'
      return [{ clientMsgId, text: prompt, images, recovered: true }]
    })
  }

  public withdraw(entry: SteerEntry, cancel: CancelSteer): Promise<boolean> {
    entry.withdrawal ??= cancel(entry.uuid)
    return entry.withdrawal
  }
}
