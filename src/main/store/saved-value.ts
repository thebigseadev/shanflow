// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../platform/logger'
import type { SavedValues } from '../ports'

const log = logger('store')

export function savedValue(values: SavedValues, name: string): unknown {
  try {
    return values.get(name)
  } catch (error) {
    log.error('a saved value counts as none', error)
    return undefined
  }
}

export function savedList<T>(values: SavedValues, name: string): T[] {
  const list = savedValue(values, name)
  return Array.isArray(list) ? (list as T[]) : []
}
