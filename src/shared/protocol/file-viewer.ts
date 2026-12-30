// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesSummary } from './changes'

export type FileViewerKind = 'text' | 'binary' | 'image' | 'missing'

export interface InlineDoc {
  id: string
  text?: string | undefined
  dataUrl?: string | undefined
  reply?: boolean | undefined
}

export interface ViewerProject {
  id: string
  name: string
  path: string
  worktree?: FilesWorktree | undefined
  sessionId?: string | undefined
}

export interface ViewerGit {
  root: string
  summary: ChangesSummary
}

export interface FilesWorktree {
  name: string
  branch?: string | undefined
}

export interface FileOpenRequest {
  path?: string | undefined
  line?: number | undefined
  inline?: InlineDoc | undefined
  project?: ViewerProject | undefined
}

export interface DirEntry {
  path: string
  name: string
  kind: 'file' | 'dir'
  ignored?: boolean
}

export interface FileContent {
  kind: FileViewerKind
  path: string
  text?: string
  totalLines?: number
  truncated?: boolean
  size?: number
  dataUrl?: string
  lang?: string
  line?: number
  reply?: boolean | undefined
}

export interface FindInPageOptions {
  forward?: boolean
  findNext?: boolean
}

export interface FindResult {
  matches: number
  activeMatchOrdinal: number
}

export interface FileChanged {
  path: string
}

export interface DemoMount {
  url: string
  tooBig: boolean
  canOpen: boolean
}

export interface FileViewerApi {
  openFileViewer(req: FileOpenRequest): Promise<void>
  readFile(path: string, line?: number): Promise<FileContent>
  fileViewerReady(): Promise<void>
  onFileOpen(handler: (req: FileOpenRequest) => void): () => void
  findInPage(text: string, options?: FindInPageOptions): Promise<void>
  stopFindInPage(): Promise<void>
  onFindResult(handler: (result: FindResult) => void): () => void
  watchViewerFile(path: string): Promise<void>
  unwatchViewerFile(path: string): Promise<void>
  onFileChanged(handler: (change: FileChanged) => void): () => void
  onViewerGit(handler: (git: ViewerGit) => void): () => void
  mountDemo(path: string): Promise<DemoMount>
  onDemoBlocked(handler: (guestId: number) => void): () => void
  listRootDir(root: string, relDir: string): Promise<DirEntry[]>
  filterRootFiles(root: string, query: string): Promise<string[]>
  resolveRootPaths(root: string, paths: string[]): Promise<Record<string, string>>
  pathKind(path: string): Promise<'file' | 'dir' | null>
  ignoreRootFiles(root: string, paths: string[]): Promise<void>
}
