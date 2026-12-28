// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { WebContents } from 'electron'

export interface BrowserEmbedder {
  embedIn(embedder: WebContents): void
  guardWindow(host: WebContents): void
  hostWindow(host: WebContents, sessionId: string): void
  closeWindow(): void
}
