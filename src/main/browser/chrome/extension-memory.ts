// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProfileFile } from './profile-book'

export interface ExtensionMemory extends ProfileFile {
  isKnown(): boolean
  know(): void
}
