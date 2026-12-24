// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, ImageApi, PinApi, SearchApi, SessionApi } from '@shared/protocol'
import { command } from './command'

export const sessionCommands: { [K in keyof (SessionApi & PinApi & ImageApi & SearchApi)]: BridgeFn<K> } = {
  listSessions: command('listSessions'),
  listRunning: command('listRunning'),
  createSession: command('createSession'),
  resumeSession: command('resumeSession'),
  forkSession: command('forkSession'),
  rewindSession: command('rewindSession'),
  previewRewindFiles: command('previewRewindFiles'),
  warmNewSession: command('warmNewSession'),
  warmSession: command('warmSession'),
  warmNewThread: command('warmNewThread'),
  getHistory: command('getHistory'),
  getSubAgentRuns: command('getSubAgentRuns'),
  getSubAgentMeta: command('getSubAgentMeta'),
  getWorkflowAgentHistory: command('getWorkflowAgentHistory'),
  getSubAgentEffort: command('getSubAgentEffort'),
  getUsage: command('getUsage'),
  getSupportedModels: command('getSupportedModels'),
  recheckClaudeModels: command('recheckClaudeModels'),
  repairSession: command('repairSession'),
  copyImage: command('copyImage'),
  readImageFile: command('readImageFile'),
  fullImage: command('fullImage'),
  renameSession: command('renameSession'),
  archiveSession: command('archiveSession'),
  unarchiveSession: command('unarchiveSession'),
  listArchivedSessions: command('listArchivedSessions'),
  deleteSessions: command('deleteSessions'),
  moveSession: command('moveSession'),
  pinSession: command('pinSession'),
  savePinOrder: command('savePinOrder'),
  searchSessions: command('searchSessions'),
  warmSearch: command('warmSearch')
}
