// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey, Translator } from '@shared/i18n'
import type { DataNotice } from './sqlite/data-notices'
import type { StorageError, StorageErrorKind } from './sqlite/storage-error'

export interface StorageMessage {
  title: string
  detail: string
}

const WHAT_TO_DO: Record<StorageErrorKind, MessageKey> = {
  newer: 'main.dialog.data.newer',
  'cannot-open': 'main.dialog.data.cannotOpen',
  'import-failed': 'main.dialog.data.importFailed',
  'app-json-unreadable': 'main.dialog.data.unreadable'
}

const REPAIRS = {
  restored: { title: 'main.dialog.data.restored.title', detail: 'main.dialog.data.restored' },
  'imported-again': { title: 'main.dialog.data.importedAgain.title', detail: 'main.dialog.data.importedAgain' },
  'started-new': { title: 'main.dialog.data.startedNew.title', detail: 'main.dialog.data.startedNew' }
} as const

const paragraphs = (...parts: string[]): string => parts.join('\n\n')

export function stoppedMessage(error: StorageError, { t }: Translator): StorageMessage {
  const whatToDo = t(error.isDiskFull ? 'main.dialog.data.diskFull' : WHAT_TO_DO[error.kind])
  const reason = error.kind === 'newer' ? '' : `\n${error.reason}`
  return { title: t('main.dialog.data.cantOpen.title'), detail: paragraphs(whatToDo, `${error.path}${reason}`) }
}

export function noticeMessage(notice: DataNotice, { t, date }: Translator): StorageMessage {
  if (notice.kind === 'older-version-worked') {
    const since = date(notice.since, { dateStyle: 'medium', timeStyle: 'short' })
    const detail = `${t('main.dialog.data.olderVersion', { date: since })}\n${notice.folder}`
    return { title: t('main.dialog.data.olderVersion.title'), detail }
  }
  const { title, detail } = REPAIRS[notice.kind]
  const damaged = notice.damaged === undefined ? [] : [`${t('main.dialog.data.damagedFile')}\n${notice.damaged}`]
  return { title: t(title), detail: paragraphs(t(detail, { file: notice.file }), ...damaged) }
}
