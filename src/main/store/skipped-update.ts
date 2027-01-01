// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import type { SkippedVersion } from '../updates/self-update'
import { savedValue } from './saved-value'

export class SkippedUpdateStore implements SkippedVersion {
  public constructor(private readonly values: SavedValues) {}

  public get(): string | null {
    const version = savedValue(this.values, SAVED_VALUE.updateSkipped)
    return typeof version === 'string' ? version : null
  }

  public set(version: string): void {
    this.values.set(SAVED_VALUE.updateSkipped, version)
  }
}
