// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import { importAgyOwnSessions, importAntigravity } from './import/antigravity'
import { importAppJson } from './import/app-json'
import { importBoards, importSessionMaps } from './import/boards'
import { importChat } from './import/chat'
import type { ImportedRows } from './import/imported-rows'
import { importSchedules, importSmartRuns } from './import/lists'
import type { OldProfile, WhenUnreadable } from './import/old-profile'
import { importSessionLogs } from './import/session-logs'
import { importSideChats } from './import/side-chats'
import { importSingleFiles } from './import/single-files'
import { importThinking } from './import/thinking'
import { importTimeline } from './import/timeline'
import { importDrafts, importQueues } from './import/unsent'
import { importStamp } from './older-version'
import { HISTORY_STEPS, RECORDS_STEPS } from './schema'

export type DataFileName = 'shanflow.db' | 'history.db'

export interface DataFile {
  name: DataFileName
  steps: readonly string[]
  importers: ReadonlyArray<(old: OldProfile, rows: ImportedRows) => void>
  finish(old: OldProfile, rows: ImportedRows): void
  whenUnreadable: WhenUnreadable
}

export const RECORDS: DataFile = {
  name: 'shanflow.db',
  steps: RECORDS_STEPS,
  importers: [
    importAppJson,
    importBoards,
    importSessionMaps,
    importQueues,
    importDrafts,
    importSchedules,
    importSmartRuns,
    importSingleFiles,
    importAgyOwnSessions
  ],
  finish: importStamp,
  whenUnreadable: 'fail'
}

export const HISTORY: DataFile = {
  name: 'history.db',
  steps: HISTORY_STEPS,
  importers: [importChat, importTimeline, importThinking, importSessionLogs, importSideChats, importAntigravity],
  finish: () => undefined,
  whenUnreadable: 'skip'
}

export const pathOf = (userData: string, { name }: DataFile): string => join(userData, name)
