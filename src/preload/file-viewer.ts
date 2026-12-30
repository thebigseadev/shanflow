// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  CHANNELS,
  type FileChanged,
  type FileOpenRequest,
  type FileViewerApi,
  type FindResult,
  type ViewerGit
} from '@shared/protocol'
import { command, listen } from './command'

export const fileViewerBridge: FileViewerApi = {
  openFileViewer: command('openFileViewer'),
  readFile: command('readFile'),
  fileViewerReady: command('fileViewerReady'),
  findInPage: command('findInPage'),
  stopFindInPage: command('stopFindInPage'),
  watchViewerFile: command('watchViewerFile'),
  unwatchViewerFile: command('unwatchViewerFile'),
  mountDemo: command('mountDemo'),
  listRootDir: command('listRootDir'),
  filterRootFiles: command('filterRootFiles'),
  resolveRootPaths: command('resolveRootPaths'),
  pathKind: command('pathKind'),
  ignoreRootFiles: command('ignoreRootFiles'),

  onFileOpen: listen<FileOpenRequest>(CHANNELS.fileOpen),
  onFindResult: listen<FindResult>(CHANNELS.findResult),
  onFileChanged: listen<FileChanged>(CHANNELS.fileChanged),
  onViewerGit: listen<ViewerGit>(CHANNELS.viewerGit),
  onDemoBlocked: listen<number>(CHANNELS.demoBlocked)
}
