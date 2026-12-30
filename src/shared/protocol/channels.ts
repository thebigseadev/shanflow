// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Api } from './api'

export const CHANNELS = {
  invoke: 'api:invoke',
  event: 'api:event',
  fileOpen: 'api:fileopen',
  findResult: 'api:findresult',
  fileChanged: 'api:filechanged',
  viewerGit: 'api:viewergit',
  demoBlocked: 'api:demoblocked',
  reviewChanges: 'api:reviewchanges',
  timeline: 'api:timeline',
  ptyInput: 'api:ptyinput',
  ptyData: 'api:ptydata',
  menuCommand: 'api:menucommand',
  toolPush: 'api:toolpush'} as const

export type CommandName = Exclude<
  keyof Api,
  | 'onEvent'
  | 'onMenuCommand'
  | 'onFileOpen'
  | 'onFindResult'
  | 'onFileChanged'
  | 'onDemoBlocked'
  | 'onViewerGit'
  | 'onReviewChanges'
  | 'onTimeline'
  | 'platform'
  | 'homeDir'
  | 'folderQuestion'
  | 'pathForFile'
  | 'onPtyData'
  | 'sendPtyInput'
  | 'onToolPush'
>

export type BridgeFn<N extends CommandName> = Api[N]

export type PreloadNonCommand = Pick<Api, Exclude<keyof Api, CommandName>>
