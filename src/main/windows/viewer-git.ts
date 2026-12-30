// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesSummary, ViewerGit } from '@shared/protocol'

export interface ViewerGitDeps {
  changesOf(sessionId: string): Promise<ChangesSummary>
  sessionCwd(sessionId: string): string | null
  acquireWatch(cwd: string, onDirty: () => void): () => void
}

export class ViewerGitFeed {
  private shown: string | null = null
  private release: (() => void) | null = null

  public constructor(
    private readonly deps: ViewerGitDeps,
    private readonly send: (git: ViewerGit) => void
  ) {}

  public show(sessionId: string): void {
    if (sessionId === this.shown) return
    this.stop()
    const cwd = this.deps.sessionCwd(sessionId)
    if (!cwd) return
    this.shown = sessionId
    const read = (): void => void this.read(sessionId, cwd)
    this.release = this.deps.acquireWatch(cwd, read)
    read()
  }

  public stop(): void {
    this.release?.()
    this.release = null
    this.shown = null
  }

  private async read(sessionId: string, root: string): Promise<void> {
    const summary = await this.deps.changesOf(sessionId).catch(() => null)
    if (summary && this.shown === sessionId) this.send({ root, summary })
  }
}
