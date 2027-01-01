// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const SAVED_VALUE = {
  importedAt: 'importedAt',
  dataNotices: 'dataNotices',
  legacyChatsImported: 'legacyChatsImported',
  createdRequests: 'createdRequests',
  requestsLookedBack: 'requestsLookedBack',
  toolWindowFrames: 'toolWindowFrames',
  browserProfiles: 'browserProfiles',
  browserExtensionKnown: 'browserExtensionKnown',
  updateSkipped: 'updateSkipped',
  agyOwnSessions: 'agyOwnSessions'
} as const

export const browserHistoryOf = (projectPath: string): string => `browserHistory:${projectPath}`

export interface SavedValues {
  get(name: string): unknown
  set(name: string, value: unknown): void
  delete(name: string): void
}
