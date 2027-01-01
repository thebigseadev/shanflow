// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, powerMonitor } from 'electron'
import type { AgentEvent, QuitFacts } from '@shared/protocol'
import { createWindow, reopenMainWindow } from '../windows/main-window'
import { wireCrashMessage } from '../windows/crash-message'
import { failedPage } from '../windows/failed-page'
import { keepAppWindowsUnzoomed } from '../windows/window-shared'
import { limitAppPages } from '../windows/page-requests'
import { logger } from '../platform/logger'

const log = logger('quit')

export class QuitGate {
  private confirmed = false
  private reopen = false
  public get isConfirmed(): boolean {
    return this.confirmed
  }
  public get reopens(): boolean {
    return this.reopen
  }
  public confirm(): void {
    this.confirmed = true
  }
  public reopenAfter(): void {
    this.reopen = true
  }
  public cancelReopen(): void {
    this.reopen = false
  }
}

export interface ShutdownTargets {
  disposeManager(): Promise<void> | undefined
  closeAppTools(): void
  disposeDiagramValidator(): void
  stopLocalHistory(): void
  disposeTerminals(): void
  disposeSmartRuns(): void
  shutdownProviders(): void
}

export type QuitDecision = 'proceed' | 'sheet' | 'reopen'
export function decideQuit(facts: QuitFacts, hasLiveWindow: boolean): QuitDecision {
  const nothingAtStake = facts.running === 0 && facts.large === 0 && !facts.scheduled && !facts.processes
  if (nothingAtStake) return 'proceed'
  if (hasLiveWindow) return 'sheet'
  return facts.scheduled ? 'reopen' : 'proceed'
}

export interface AppLifecycleDeps {
  quit: QuitGate
  emit(event: AgentEvent): void
  quitFacts(): QuitFacts
  hasLiveWindow(): boolean
  preWarmBoot(): void
  ensureProxy(): void | Promise<void>
  reconcileLocalHistory(): void
  importSessions(): void
  quitting(via: 'user' | 'shutdown', running: boolean): Promise<void> | undefined
  installUpdate(): boolean
  restartIntoUpdate(): boolean
  shutdown: ShutdownTargets
}

export interface AppLifecycle {
  holdClose(): boolean
  machineEnding(): void
}

export function registerAppLifecycle(deps: AppLifecycleDeps): AppLifecycle {
  let ending = false
  const machineEnding = (): void => {
    ending = true
  }
  keepAppWindowsUnzoomed()
  wireCrashMessage({
    workRunning: () => {
      const { running, processes = 0 } = deps.quitFacts()
      return running + processes > 0
    },
    restart: () => {
      deps.quit.confirm()
      if (deps.restartIntoUpdate()) return
      deps.quit.reopenAfter()
      app.quit()
    },
    quit: () => {
      deps.quit.confirm()
      app.quit()
    }
  })
  app.whenReady().then(() => {
    limitAppPages()
    createWindow()
    powerMonitor.on('shutdown', machineEnding)
    if (process.env.E2E_HEADLESS !== '1') deps.preWarmBoot()
    void deps.ensureProxy()
    deps.reconcileLocalHistory()
    deps.importSessions()
    app.on('activate', () => reopenMainWindow('dock or relaunch'))
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('second-instance', (_e, argv) => reopenMainWindow(`second launch ${argv.join(' ')}`))

  const opensSheet = (hasLiveWindow: boolean): boolean => {
    if (failedPage.shown) {
      log.info(`[${process.pid}] quit asked: proceed, the window couldn't be shown`)
      return false
    }
    const asked = deps.quitFacts()
    const facts = ending ? { ...asked, scheduled: undefined, scheduledNext: undefined } : asked
    const decision = decideQuit(facts, hasLiveWindow)
    log.info(`[${process.pid}] quit asked: ${decision}`, facts)
    if (decision === 'proceed') return false
    if (decision === 'reopen') reopenMainWindow('quit with a schedule on')
    deps.emit({ type: 'quit.sheet', facts })
    return true
  }

  app.on('before-quit', (e) => {
    if (!deps.quit.isConfirmed) {
      if (opensSheet(deps.hasLiveWindow())) return e.preventDefault()
      deps.quit.confirm()
    }
    if (deps.installUpdate()) {
      deps.quit.cancelReopen()
      e.preventDefault()
    }
  })

  let draining = false
  app.on('will-quit', (e) => {
    if (draining) return
    log.info(`[${process.pid}] will-quit: shutting down${deps.quit.reopens ? ', then reopening' : ''}`)
    if (deps.quit.reopens) app.relaunch()
    const usageSent = deps.quitting(ending ? 'shutdown' : 'user', deps.quitFacts().running > 0)
    const t = deps.shutdown
    const managerGone = step('disposeManager', () => t.disposeManager())
    step('closeAppTools', () => t.closeAppTools())
    step('disposeDiagramValidator', () => t.disposeDiagramValidator())
    step('stopLocalHistory', () => t.stopLocalHistory())
    step('disposeTerminals', () => t.disposeTerminals())
    step('disposeSmartRuns', () => t.disposeSmartRuns())
    step('shutdownProviders', () => t.shutdownProviders())
    const holds = [managerGone && 'the Codex app-server or a draft', usageSent && 'the last usage batch'].filter(Boolean)
    log.info(`[${process.pid}] will-quit: ${holds.length > 0 ? `holding for ${holds.join(' and ')}` : 'done'}`)
    if (!managerGone && !usageSent) return
    draining = true
    e.preventDefault()
    void Promise.allSettled([managerGone, usageSent]).finally(() => app.quit())
  })

  return { holdClose: () => !deps.quit.isConfirmed && opensSheet(deps.hasLiveWindow()), machineEnding }
}

function step<T>(name: string, run: () => T): T | undefined {
  try {
    return run()
  } catch (err) {
    log.warn(`[${process.pid}] will-quit: ${name} failed: ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }
}
