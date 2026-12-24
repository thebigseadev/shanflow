// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PromptFile } from '@shared/protocol'

export interface StagingService {
  stage(sessionId: string, name: string, mediaType: string, dataBase64: string): Promise<PromptFile>
  stagePath(sessionId: string, srcPath: string, mediaType: string): Promise<PromptFile>
  readopt(sessionId: string, files: readonly PromptFile[]): void
  unstage(sessionId: string, id: string): void
  pathFor(sessionId: string, id: string): string | null
  dir(sessionId: string): string
  sweep(sessionId: string): void
}
