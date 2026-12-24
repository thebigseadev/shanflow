// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { isCrashReason } from '../analytics/usage-policy'
import { readGraphicsModel } from '../platform/graphics-model'
import { logger } from '../platform/logger'

const rlog = logger('renderer')

function roughMemory(kb: number): string {
  const mb = kb / 1024
  const step = mb < 1000 ? 100 : 1000
  return `${Math.round(mb / step) * step}MB`
}

function systemMemoryNote({ free, swapFree }: { free: number; swapFree?: number }): string {
  return `free=${roughMemory(free)}${swapFree === undefined ? '' : ` commitFree=${roughMemory(swapFree)}`}`
}

export class CrashRecord {
  private crashes = 0
  private gpuCrash = 'none'
  private graphicsModel: Promise<string> | undefined
  private windowCreatedAt = 0
  private pageLoaded = false
  public everLoaded = false

  public watchGraphics(): void {
    app.on('child-process-gone', (_e, { type, reason, exitCode }) => {
      if (type !== 'GPU' || reason === 'clean-exit') return
      this.gpuCrash = `${reason}(${exitCode})`
      if (isCrashReason(reason)) rlog.error(`graphics process gone: reason=${reason} exitCode=${exitCode}`)
    })
  }

  public windowCreated(contents: Electron.WebContents): void {
    this.windowCreatedAt = Date.now()
    this.pageLoaded = false
    contents.on('did-finish-load', () => {
      this.pageLoaded = true
      this.everLoaded = true
    })
  }

  public loadBegan(): void {
    this.pageLoaded = false
  }

  public rendererGone({ reason, exitCode }: Electron.RenderProcessGoneDetails, memory: string, now: number): void {
    const crashed = reason !== 'clean-exit'
    if (crashed) this.crashes++
    const line = `render process gone: reason=${reason} exitCode=${exitCode} ${memory} ${this.windowFacts(now)}`
    if (!crashed) rlog.error(line)
    else void this.logCrash(`${line} os=${process.getSystemVersion()}`)
  }

  private windowFacts(now: number): string {
    const up = Math.round((now - this.windowCreatedAt) / 1000)
    const page = this.pageLoaded ? 'loaded' : 'loading'
    return `crash=${this.crashes} up=${up}s page=${page} gpuCrash=${this.gpuCrash} ${systemMemoryNote(process.getSystemMemoryInfo())}`
  }

  private async logCrash(line: string): Promise<void> {
    if (process.platform !== 'win32') return rlog.error(line)
    this.graphicsModel ??= readGraphicsModel()
    rlog.error(`${line} gpu=${await this.graphicsModel}`)
  }
}
