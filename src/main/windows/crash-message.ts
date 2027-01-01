// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { dialog, type BrowserWindow } from 'electron'
import { mainT } from '../i18n/main-translator'
import { logger } from '../platform/logger'

const log = logger('window')
const TRY_AGAIN = 0
const QUIT = 1

export interface CrashAnswers {
  workRunning(): boolean
  restart(): void
  quit(): void
}

let answers: CrashAnswers
let asking = false

export function wireCrashMessage(a: CrashAnswers): void {
  answers = a
}

export const workRunning = (): boolean => answers.workRunning()

export const askingAfterCrashes = (): boolean => asking

function parentOf(win: BrowserWindow, working: boolean): BrowserWindow | undefined {
  if (process.platform !== 'darwin') return undefined
  if (working && !win.isVisible()) {
    if (win.isMinimized()) win.restore()
    win.show()
  }
  return working || win.isVisible() ? win : undefined
}

export async function askAfterCrashes(win: BrowserWindow, everLoaded: boolean, reload: () => void): Promise<void> {
  asking = true
  const { t } = mainT()
  const working = answers.workRunning()
  const detail = [t('main.dialog.windowCrash.closed')]
  if (process.platform === 'win32' && !everLoaded) detail.push(t('main.dialog.windowCrash.security'))
  if (working) detail.push(t('main.dialog.windowCrash.working'))
  const box: Electron.MessageBoxOptions = {
    type: 'error',
    message: t('main.dialog.windowCrash.title'),
    detail: detail.join('\n\n'),
    buttons: [t('main.dialog.windowCrash.tryAgain'), t('main.dialog.windowCrash.quit')],
    defaultId: TRY_AGAIN,
    cancelId: QUIT,
    noLink: true
  }
  const parent = parentOf(win, working)
  const { response } = await (parent ? dialog.showMessageBox(parent, box) : dialog.showMessageBox(box))
  asking = false
  const next = response !== TRY_AGAIN ? 'quit' : answers.workRunning() ? 'reload' : 'restart'
  log.info(`window crash message answered: ${next}`)
  if (next === 'reload') reload()
  else answers[next]()
}
