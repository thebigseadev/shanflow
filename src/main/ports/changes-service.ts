// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BranchChanges, BranchInfo, ChangesSummary, DiffIgnore, FileVsBranch, GitCommit, GitLogPage } from '@shared/protocol'

export interface ChangesService {
  getChanges(cwd: string, ignore?: DiffIgnore): Promise<ChangesSummary>
  gitBranch(cwd: string): Promise<string | null>
  gitElsewhere(cwd: string): Promise<boolean>
  listBranches(cwd: string): Promise<BranchInfo[]>
  getBranchChanges(cwd: string, base: string, ignore?: DiffIgnore): Promise<BranchChanges>
  gitLog(cwd: string, opts: { path?: string | undefined; skip: number }): Promise<GitLogPage>
  commitsNamed(cwd: string, hashes: string[]): Promise<Map<string, GitCommit>>
  commitChanges(cwd: string, hash: string): Promise<ChangesSummary>
  branchTipChanges(cwd: string, branch: string, base: string): Promise<BranchChanges>
  fileLog(path: string, skip: number): Promise<GitLogPage>
  listBranchesAt(path: string): Promise<BranchInfo[]>
  diffFileWithBranch(path: string, branch: string): Promise<FileVsBranch>
  currentText(path: string): Promise<string | null>
  fileAtRef(cwd: string, ref: string, rel: string): Promise<string | null>
}
