// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { keepSessionRecordsIn } from '../platform/kept-session-records'
import { SmartRunStore } from '../smart-run/smart-run-store'
import type { SessionRecords } from '../ports'
import { AsideRecordsStore } from './aside-records'
import { BrowserExtensionStore } from './browser-extension-store'
import { BrowserHistoryStore } from './browser-history-store'
import { importLegacyChats } from './chat-legacy-import'
import { CreatedRequestsStore } from './created-requests'
import { LookedBackStore } from './looked-back'
import { NestRecordsStore } from './nest-records'
import { projectToolStores } from './project-tool-stores'
import { SavedSchedules } from './schedule-store'
import { SideChatSpendStore } from './side-chat-spend-store'
import { SkippedUpdateStore } from './skipped-update'
import { SqliteChatStore } from './sqlite/chat-store'
import { forgetNotices } from './sqlite/data-notices'
import type { Database } from './sqlite/database'
import { openData, type AppData } from './sqlite/open-data'
import { RowPersistence } from './sqlite/row-persistence'
import { SqliteSavedRows } from './sqlite/saved-rows'
import { SqliteSavedValues } from './sqlite/saved-values'
import { SqliteSessionRecords } from './sqlite/session-records'
import { startBackups } from './sqlite/start-backups'
import { startCheckpoints } from './sqlite/start-checkpoints'
import { reasonOf, StorageError } from './sqlite/storage-error'
import { SqliteTimelineStore } from './sqlite/timeline-store'
import { quitWithoutData, tellNotices } from './storage-dialogs'
import { createStores, type Stores } from './store'
import { SavedToolWindowFrames } from './tool-window-frames'
import { unsentStores } from './unsent-stores'

function savedApart({ records, history }: AppData) {
  const values = new SqliteSavedValues(records)
  return {
    savedValues: values,
    browserHistory: new BrowserHistoryStore(values),
    browserExtension: new BrowserExtensionStore(values),
    createdRequests: new CreatedRequestsStore(values),
    lookedBack: new LookedBackStore(values),
    toolWindowFrames: new SavedToolWindowFrames(values),
    skippedUpdate: new SkippedUpdateStore(values),
    schedules: new SavedSchedules(new SqliteSavedRows(records, 'schedules')),
    smartRuns: new SmartRunStore(new SqliteSavedRows(records, 'smart_runs')),
    chat: new SqliteChatStore(history),
    timeline: new SqliteTimelineStore(history)
  }
}

const recordStores = (records: SessionRecords) => ({
  sessionRecords: records,
  nestRecords: new NestRecordsStore(records),
  asideRecords: new AsideRecordsStore(records),
  sideChatSpend: new SideChatSpendStore(records)
})

function storesWithFiles(records: Database, userData: string, projects: Stores['projects']) {
  return { ...unsentStores(records, userData), ...projectToolStores(records, userData, (id) => projects.getProject(id)?.path) }
}

export type AppStores = Stores & ReturnType<typeof savedApart> & ReturnType<typeof recordStores> & ReturnType<typeof storesWithFiles>

function closeOnExit(data: AppData, persist: RowPersistence): void {
  process.once('exit', () => {
    persist.saveForgotten()
    data.records.close()
    data.history.close()
  })
}

function storesOver(data: AppData, userData: string): AppStores {
  const persist = new RowPersistence(data.records)
  const records = new SqliteSessionRecords(data.history)
  keepSessionRecordsIn(records)
  const inMemory = createStores(persist)
  const stores = { ...inMemory, ...savedApart(data), ...recordStores(records), ...storesWithFiles(data.records, userData, inMemory.projects) }
  closeOnExit(data, persist)
  void importLegacyChats(stores.chat, stores.savedValues, stores.projects.listProjects().map(({ path }) => path))
  return stores
}

export function openStores(userData: string = app.getPath('userData')): AppStores {
  try {
    const data = openData(userData)
    const stores = storesOver(data, userData)
    startBackups(data)
    startCheckpoints(data)
    tellNotices(data.notices, () => forgetNotices(data.records))
    return stores
  } catch (error) {
    return quitWithoutData(error instanceof StorageError ? error : new StorageError('cannot-open', userData, reasonOf(error), error))
  }
}
