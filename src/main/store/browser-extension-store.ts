// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExtensionMemory } from '../browser/chrome/extension-memory'
import type { ProfileRecord } from '../browser/chrome/profile-book'
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import { savedList, savedValue } from './saved-value'

export class BrowserExtensionStore implements ExtensionMemory {
  public constructor(private readonly values: SavedValues) {}

  public isKnown(): boolean {
    return savedValue(this.values, SAVED_VALUE.browserExtensionKnown) === true
  }

  public know(): void {
    this.values.set(SAVED_VALUE.browserExtensionKnown, true)
  }

  public read(): ProfileRecord[] {
    return savedList(this.values, SAVED_VALUE.browserProfiles)
  }

  public write(rows: ProfileRecord[]): void {
    this.values.set(SAVED_VALUE.browserProfiles, rows)
  }
}
