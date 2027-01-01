// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, dialog, type BrowserWindow } from 'electron'
import { createTranslator, negotiateLocale } from '@shared/i18n'
import { mainT } from '../i18n/main-translator'
import { logger } from '../platform/logger'
import type { DataNotice } from './sqlite/data-notices'
import type { StorageError } from './sqlite/storage-error'
import { noticeMessage, stoppedMessage } from './storage-messages'

const log = logger('storage')
const isHidden = process.env.E2E_HEADLESS === '1'

export function quitWithoutData(error: StorageError): never {
  log.error('the data can’t be opened', error)
  const { title, detail } = stoppedMessage(error, createTranslator(negotiateLocale(app.getPreferredSystemLanguages())))
  if (!isHidden) dialog.showErrorBox(title, detail)
  app.exit(1)
  throw error
}

async function show(notices: readonly DataNotice[], win: BrowserWindow): Promise<void> {
  for (const notice of notices) {
    const { title, detail } = noticeMessage(notice, mainT())
    await dialog.showMessageBox(win, { type: 'warning', message: title, detail, buttons: [mainT().t('main.update.ok.button')], noLink: true })
  }
}

export function tellNotices(notices: readonly DataNotice[], onTold: () => void): void {
  if (notices.length === 0) return
  for (const notice of notices) log.warn('about the data', JSON.stringify(notice))
  if (isHidden) return onTold()
  app.once('browser-window-created', (_event, win) => win.once('show', () => void show(notices, win).then(onTold)))
}
