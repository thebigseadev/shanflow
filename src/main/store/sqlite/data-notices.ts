// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { SAVED_VALUE } from '../../ports/saved-values'
import { savedList } from '../saved-value'
import type { DataFileName } from './data-files'
import type { Database } from './database'
import { SqliteSavedValues } from './saved-values'

export type DataNotice =
  | { kind: 'restored' | 'imported-again' | 'started-new'; file: DataFileName; damaged?: string | undefined }
  | { kind: 'older-version-worked'; since: number; folder: string }

const subjectOf = (notice: DataNotice): string => (notice.kind === 'older-version-worked' ? notice.kind : notice.file)

export const noticesIn = (records: Database): DataNotice[] => savedList<DataNotice>(new SqliteSavedValues(records), SAVED_VALUE.dataNotices)

export function saveNotice(records: Database, notice: DataNotice): void {
  const others = noticesIn(records).filter((kept) => subjectOf(kept) !== subjectOf(notice))
  new SqliteSavedValues(records).set(SAVED_VALUE.dataNotices, [...others, notice])
}

export const forgetNotices = (records: Database): void => new SqliteSavedValues(records).delete(SAVED_VALUE.dataNotices)
