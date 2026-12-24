// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type net from 'node:net'
import { logger } from '../../platform/logger'
import type { ChromeTabEvent, ProfileLink } from '../../ports'
import { frame, FrameReader } from './host-framing'

const log = logger('browser/chrome')
const REQUEST_MS = 30_000

export class ChromeUnavailable extends Error {
  public constructor() {
    super('The browser is not connected.')
    this.name = 'ChromeUnavailable'
  }
}

export class ChromeCommandError extends Error {
  public constructor(message: string) {
    super(message)
    this.name = 'ChromeCommandError'
  }
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (err: Error) => void
  done: () => void
}

export class HostConnection {
  public saysVersion = false
  private readonly pending = new Map<number, Pending>()
  private readonly reader = new FrameReader()
  private seq = 0

  public constructor(
    private readonly socket: net.Socket,
    onMessage: (msg: Record<string, unknown>) => void,
    onClose: () => void
  ) {
    socket.on('error', () => socket.destroy())
    socket.on('close', () => {
      for (const p of [...this.pending.values()]) {
        p.done()
        p.reject(new ChromeUnavailable())
      }
      onClose()
    })
    socket.on('data', (chunk: Buffer) => {
      for (const msg of this.read(chunk)) {
        if (socket.destroyed) return
        if (typeof msg === 'object' && msg !== null) onMessage(msg as Record<string, unknown>)
      }
    })
  }

  public send(msg: object): void {
    this.socket.write(frame(msg))
  }

  public close(): void {
    this.socket.destroy()
  }

  public answered(msg: Record<string, unknown>): void {
    const p = this.pending.get(msg.id as number)
    if (!p) return
    p.done()
    if (typeof msg.error === 'string') p.reject(new ChromeCommandError(msg.error))
    else p.resolve(msg.result)
  }

  public request<T>(method: string, params: object, signal?: AbortSignal): Promise<T> {
    if (this.socket.destroyed) return Promise.reject(new ChromeUnavailable())
    if (signal?.aborted) return Promise.reject(new ChromeCommandError('stopped'))
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => settle(() => reject(new ChromeCommandError(`${method} timed out`))), REQUEST_MS)
      const onAbort = (): void => settle(() => reject(new ChromeCommandError('stopped')))
      const done = (): void => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        this.pending.delete(id)
      }
      const settle = (fn: () => void): void => {
        done()
        fn()
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, done })
      this.send({ t: 'req', id, method, params })
    })
  }

  private read(chunk: Buffer): unknown[] {
    try {
      return this.reader.push(chunk)
    } catch (err) {
      log.warn(`dropped the host: ${String(err)}`)
      this.close()
      return []
    }
  }
}

export class ProfileLine implements ProfileLink {
  public connection: HostConnection | undefined
  private readonly events = new Set<(event: ChromeTabEvent) => void>()
  private readonly drops = new Set<() => void>()

  public request<T>(method: string, params: object, signal?: AbortSignal): Promise<T> {
    return this.connection?.request<T>(method, params, signal) ?? Promise.reject(new ChromeUnavailable())
  }

  public onTabEvent(cb: (event: ChromeTabEvent) => void): () => void {
    this.events.add(cb)
    return () => this.events.delete(cb)
  }

  public onDropped(cb: () => void): () => void {
    this.drops.add(cb)
    return () => this.drops.delete(cb)
  }

  public event(event: ChromeTabEvent): void {
    for (const cb of this.events) cb(event)
  }

  public dropped(): void {
    this.connection = undefined
    for (const cb of this.drops) cb()
  }
}
