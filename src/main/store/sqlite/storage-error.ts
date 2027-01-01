// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isDiskFull } from './damage'

export type StorageErrorKind = 'newer' | 'cannot-open' | 'import-failed' | 'app-json-unreadable'

export class StorageError extends Error {
  public readonly isDiskFull: boolean

  public constructor(
    public readonly kind: StorageErrorKind,
    public readonly path: string,
    public readonly reason: string,
    cause?: unknown
  ) {
    super(`${kind}: ${path}: ${reason}`, { cause })
    this.name = 'StorageError'
    this.isDiskFull = isDiskFull(cause)
  }
}

export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
