// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, DictationLang } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { SpeechModelStore } from './model-store'
import type { WorkerInput, WorkerOutput } from './messages'

export interface DictationWorker {
  post(message: WorkerInput): void
  onMessage(handler: (message: WorkerOutput) => void): void
  onExit(handler: () => void): void
  kill(): void
}

export interface DictationServiceDeps {
  models: Pick<SpeechModelStore, 'model' | 'dir'>
  spawn(): DictationWorker
  emit(event: AgentEvent): void
  count(metric: 'dictation.used'): void
}

const log = logger('dictation')

const IDLE_MS = 5 * 60_000
const LOADING_MS = 2_000
const LAST_WORDS_MS = 8_000

export class DictationService {
  private worker: DictationWorker | null = null
  private ready = false
  private stopping = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private loaded: (() => void) | undefined

  public constructor(private readonly deps: DictationServiceDeps) {}

  public load(): Promise<void> {
    this.ensureWorker().post({ type: 'load', dir: this.deps.models.dir() })
    this.parkIdle()
    return new Promise((resolve) => (this.loaded = resolve))
  }

  public async start(lang: DictationLang): Promise<void> {
    if (this.deps.models.model().state !== 'ready') throw new Error('The speech model is not downloaded.')
    this.stopping = false
    clearTimeout(this.timer)
    this.ensureWorker().post({ type: 'start', lang, dir: this.deps.models.dir() })
    this.deps.count('dictation.used')
  }

  public audio(samples: Float32Array): void {
    this.worker?.post({ type: 'audio', samples })
  }

  public async stop(): Promise<void> {
    if (!this.worker) return this.deps.emit({ type: 'dictation.settled' })
    this.worker.post({ type: 'stop' })
    this.stopping = true
    this.awaitLastWords()
  }

  public cancel(): void {
    this.worker?.post({ type: 'cancel' })
    this.parkIdle()
  }

  public dispose(): void {
    this.worker?.kill()
    this.letGo()
  }

  private ensureWorker(): DictationWorker {
    if (this.worker) return this.worker
    const worker = this.deps.spawn()
    worker.onMessage((m) => {
      if (this.worker !== worker) return
      if (m.type === 'heard') {
        this.deps.emit({ type: 'dictation.text', text: m.text, final: m.final })
        this.awaitLastWords()
      } else if (m.type === 'ready') {
        log.info(`speech model ready on ${m.backend}`)
        this.ready = true
        this.loaded?.()
        this.deps.emit({ type: 'dictation.ready' })
        this.awaitLastWords()
      } else if (m.type === 'settled') {
        this.deps.emit({ type: 'dictation.settled' })
        this.parkIdle()
      } else {
        log.warn(`recognizer failed: ${m.reason}`)
        this.dispose()
        this.deps.emit({ type: 'dictation.failed' })
      }
    })
    worker.onExit(() => {
      if (this.worker !== worker) return
      this.letGo()
      this.deps.emit({ type: 'dictation.failed' })
    })
    this.worker = worker
    return worker
  }

  private letGo(): void {
    clearTimeout(this.timer)
    this.worker = null
    this.ready = false
    this.stopping = false
    this.loaded?.()
  }

  private awaitLastWords(): void {
    if (!this.stopping) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.giveUp(), this.ready ? LAST_WORDS_MS : LOADING_MS)
  }

  private giveUp(): void {
    log.warn(this.ready ? 'no last words in time' : 'stopped before the speech model was ready')
    this.deps.emit({ type: 'dictation.settled', unheard: this.ready ? 'lastwords' : 'notready' })
    if (this.ready) this.dispose()
    else this.cancel()
  }

  private parkIdle(): void {
    this.stopping = false
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.dispose(), IDLE_MS)
  }
}
