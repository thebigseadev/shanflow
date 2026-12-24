// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import type {
  BridgeAttachParams,
  BridgeAttachResult,
  BridgeInboundSink,
  BridgeMetadata,
  BridgePermissionMirror,
  RemoteBridgePort
} from '../../ports'
import { logger } from '../../platform/logger'
import { remoteSessionUrl } from '@shared/protocol'
import { createAndAttach, mintCredentials, type AttachedSession } from './bridge-attach'
import { appNoticeFrame, inboundText, mirrorable, permissionFrame, scrubTokens, shuttingDownFrame, userPromptFrame } from './bridge-controls'

const blog = logger('agent/remote-bridge')

const GUARD_TTL_MS = 60_000

interface Entry {
  readonly session: AttachedSession
  readonly replayed: Set<string>
  readonly resumed: Map<string, number>
  resumedAt?: number
  reconnecting?: boolean
  epoch: number
  expiresInSec: number
}

export function makeBridgeAdapter(): RemoteBridgePort {
  return new BridgeAdapter()
}

class BridgeAdapter implements RemoteBridgePort {
  private readonly entries = new Map<string, Entry>()

  public async attach(params: BridgeAttachParams, sink: BridgeInboundSink): Promise<BridgeAttachResult> {
    this.discard(params.sessionId)
    const outcome = await createAndAttach(params, sink, {
      onTerminal: (id) => this.dropOnTerminal(id),
      isReplayedEcho: (msg) => this.isReplayedEcho(params.sessionId, msg)
    })
    if (!outcome.ok) return { ok: false, reason: outcome.reason }
    const entry: Entry = {
      session: outcome.session,
      replayed: new Set(),
      resumed: new Map(),
      epoch: outcome.session.epoch,
      expiresInSec: outcome.session.expiresInSec
    }
    this.entries.set(params.sessionId, entry)
    blog.info(`attached ${params.sessionId.slice(0, 8)} → ${outcome.session.cseId}`)
    return this.result(entry)
  }

  public tee(sessionId: string, frame: unknown): void {
    if (!mirrorable(frame)) return
    this.guarded(sessionId, 'tee', (entry) => entry.session.handle.write(frame as SDKMessage))
  }

  public mirrorPrompt(sessionId: string, text: string): void {
    this.guarded(sessionId, 'prompt mirror', (entry) => entry.session.handle.write(userPromptFrame(text)))
  }

  public appNotice(sessionId: string, text: string): void {
    this.guarded(sessionId, 'app notice', (entry) => entry.session.handle.write(appNoticeFrame(text)))
  }

  public replayHistory(sessionId: string, frames: ReadonlyArray<unknown>): void {
    const mirror = frames.filter(mirrorable)
    if (mirror.length === 0) return
    this.guarded(sessionId, 'history replay', (entry) => {
      for (const frame of mirror) this.speakHistorical(entry, frame)
      blog.info(`replayed ${mirror.length} frames → ${entry.session.cseId}`)
    })
  }

  private speakHistorical(entry: Entry, frame: unknown): void {
    const uuid = (frame as { uuid?: unknown }).uuid
    if (typeof uuid === 'string') entry.replayed.add(uuid)
    const marked = { ...(frame as SDKMessage), historical: true }
    entry.session.handle.write(marked as SDKMessage)
  }

  public guardResume(sessionId: string, frames: ReadonlyArray<unknown>): void {
    const entry = this.entries.get(sessionId)
    if (!entry) return
    for (const text of promptTexts(frames)) entry.resumed.set(text, (entry.resumed.get(text) ?? 0) + 1)
    if (entry.resumed.size === 0) return
    entry.resumedAt = Date.now()
    blog.info(`resume guard: ${entry.resumed.size} prior prompts → ${entry.session.cseId}`)
  }

  private isReplayedEcho(sessionId: string, msg: SDKMessage): boolean {
    const entry = this.entries.get(sessionId)
    if (!entry) return false
    const uuid = (msg as { uuid?: unknown }).uuid
    if (typeof uuid === 'string' && entry.replayed.has(uuid)) return true
    if (entry.resumed.size === 0) return false
    if (entry.resumedAt !== undefined && Date.now() - entry.resumedAt > GUARD_TTL_MS) {
      entry.resumed.clear()
      return false
    }
    const spent = spendGuard(entry.resumed, inboundText(msg))
    if (spent) entry.resumedAt = Date.now()
    return spent
  }

  public sendResult(sessionId: string): void {
    this.guarded(sessionId, 'result', (entry) => entry.session.handle.sendResult())
  }

  public reportState(sessionId: string, state: 'running' | 'idle' | 'requires_action'): void {
    this.guarded(sessionId, 'state report', (entry) => entry.session.handle.reportState(state))
  }

  public reportMetadata(sessionId: string, meta: BridgeMetadata): void {
    this.guarded(sessionId, 'metadata report', (entry) => entry.session.handle.reportMetadata({ ...meta }))
  }

  public mirrorPermission(sessionId: string, req: BridgePermissionMirror): void {
    this.guarded(sessionId, 'permission mirror', (entry) => {
      entry.session.handle.sendControlRequest(permissionFrame(req))
      entry.session.handle.reportState('requires_action')
    })
  }

  public cancelPermission(sessionId: string, requestId: string): void {
    this.guarded(sessionId, 'permission cancel', (entry) => entry.session.handle.sendControlCancelRequest(requestId))
  }

  public async reconnect(sessionId: string): Promise<BridgeAttachResult> {
    const entry = this.entries.get(sessionId)
    if (!entry) return { ok: false, reason: 'network' }
    entry.reconnecting = true
    try {
      const minted = await mintCredentials(entry.session.cseId)
      if (!minted.ok) return { ok: false, reason: minted.reason }
      const { worker_jwt, api_base_url, worker_epoch, expires_in } = minted.creds
      try {
        await entry.session.handle.reconnectTransport({
          ingressToken: worker_jwt,
          apiBaseUrl: api_base_url,
          epoch: worker_epoch
        })
      } catch (err) {
        blog.warn(`reconnect failed for ${entry.session.cseId}: ${scrubTokens(err)}`)
        return { ok: false, reason: 'network' }
      }
      if (this.entries.get(sessionId) !== entry) return { ok: false, reason: 'network' }
      entry.epoch = worker_epoch
      entry.expiresInSec = expires_in
      return this.result(entry)
    } finally {
      entry.reconnecting = false
    }
  }

  public async detach(sessionId: string): Promise<{ sequenceNum: number; epoch: number } | undefined> {
    const entry = this.entries.get(sessionId)
    if (!entry) return undefined
    this.entries.delete(sessionId)
    const { handle, cseId } = entry.session
    try {
      handle.write(shuttingDownFrame(cseId))
      await handle.flush()
    } catch (err) {
      blog.warn(`detach flush failed for ${cseId}: ${scrubTokens(err)}`)
    }
    const cursors = this.cursors(entry)
    handle.close()
    blog.info(`detached ${cseId} at seq=${cursors.sequenceNum} epoch=${cursors.epoch}`)
    return cursors
  }

  private guarded(sessionId: string, what: string, op: (entry: Entry) => void): void {
    const entry = this.entries.get(sessionId)
    if (!entry) return
    try {
      op(entry)
    } catch (err) {
      blog.warn(`${what} failed for ${entry.session.cseId}, dropping the mirror: ${scrubTokens(err)}`)
      this.discard(sessionId)
    }
  }

  private dropOnTerminal(sessionId: string): void {
    if (this.entries.get(sessionId)?.reconnecting === true) return
    this.discard(sessionId)
  }

  private discard(sessionId: string): void {
    const entry = this.entries.get(sessionId)
    if (!entry) return
    this.entries.delete(sessionId)
    try {
      entry.session.handle.close()
    } catch (err) {
      blog.warn(`discard failed for ${entry.session.cseId}: ${scrubTokens(err)}`)
    }
  }

  private result(entry: Entry): BridgeAttachResult {
    const { sequenceNum, epoch } = this.cursors(entry)
    return {
      ok: true,
      cseId: entry.session.cseId,
      url: remoteSessionUrl(entry.session.cseId),
      sequenceNum,
      epoch,
      expiresInSec: entry.expiresInSec
    }
  }

  private cursors(entry: Entry): { sequenceNum: number; epoch: number } {
    const handle = entry.session.handle
    return { sequenceNum: handle.getSequenceNum(), epoch: handle.getEpoch() ?? entry.epoch }
  }
}

function promptTexts(frames: ReadonlyArray<unknown>): string[] {
  return frames
    .filter((f) => (f as { type?: string }).type === 'user')
    .map((f) => inboundText(f as SDKMessage))
    .filter((text) => text.length > 0)
}

function spendGuard(guard: Map<string, number>, text: string): boolean {
  const left = guard.get(text)
  if (left === undefined) return false
  if (left > 1) guard.set(text, left - 1)
  else guard.delete(text)
  return true
}
