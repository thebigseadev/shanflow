// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FolderTrusted } from '../ports'

let answer: FolderTrusted = () => false

export function readFolderTrustFrom(source: FolderTrusted): void {
  answer = source
}

export const folderTrusted: FolderTrusted = (cwd) => answer(cwd)
