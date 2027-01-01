// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CreatedRequest } from '@shared/protocol'
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import { savedList } from './saved-value'

export interface StoredRequest extends CreatedRequest {
  since?: number | undefined
}

export class CreatedRequestsStore {
  public constructor(private readonly values: SavedValues) {}

  public load(): StoredRequest[] {
    return savedList(this.values, SAVED_VALUE.createdRequests)
  }

  public save(requests: readonly StoredRequest[]): void {
    this.values.set(SAVED_VALUE.createdRequests, requests)
  }
}
