// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { logger } from '../../platform/logger'
import { backupOf } from './backup-file'
import { Database } from './database'
import { clearDamageMark, isDamage, isMarkedDamaged } from './damage'
import { HISTORY, pathOf, RECORDS, type DataFile } from './data-files'
import { noticesIn, saveNotice, type DataNotice } from './data-notices'
import { finishFile } from './finish-file'
import { IMPORTING, importOldFiles } from './import/import-files'
import { isSound } from './inspect'
import { olderVersionWorkedSince } from './older-version'
import { Patience } from './patience'
import { copyFile, putInPlace, removeDatabase } from './put-in-place'
import { countSchedulesFromNow } from './schedules-from-now'
import { assertCanSave, migrate, NewerDatabaseError } from './schema'
import { reasonOf, StorageError, type StorageErrorKind } from './storage-error'

const log = logger('storage')

const WAIT_MS = 5000
const RESTORING = '.restoring'
const UNFINISHED = [IMPORTING, RESTORING]
const FIRST_START = '.first-start'

const KEPT = /^(shanflow|history)\.db(\.backup|\.damaged-\d+)?$/

export interface AppData {
  records: Database
  history: Database
  notices: DataNotice[]
}

type Tell = (notice: DataNotice, newFile: string) => void

const tellInNewRecords: Tell = (notice, newFile) =>
  finishFile(newFile, (records) => {
    countSchedulesFromNow(records)
    saveNotice(records, notice)
  })

interface Replacement {
  kind: 'restored' | 'imported-again' | 'started-new'
  path: string
}

function explained<T>(kind: StorageErrorKind, path: string, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (error instanceof StorageError) throw error
    throw new StorageError(error instanceof NewerDatabaseError ? 'newer' : kind, path, reasonOf(error), error)
  }
}

class DataOpener {
  private readonly patience: Patience
  private readonly firstStartMark: string

  public constructor(
    private readonly userData: string,
    private readonly waitMs: number
  ) {
    this.patience = new Patience(waitMs)
    this.firstStartMark = `${pathOf(userData, RECORDS)}${FIRST_START}`
  }

  public open(): AppData {
    const recordsPath = pathOf(this.userData, RECORDS)
    return explained('cannot-open', recordsPath, () => {
      mkdirSync(this.userData, { recursive: true })
      const isFirstStart = this.isFirstStart()
      this.clearLeftovers()
      if (isFirstStart) explained('import-failed', recordsPath, () => this.importEverything())
      rmSync(this.firstStartMark, { force: true })
      return this.openBoth()
    })
  }

  private openBoth(): AppData {
    const records = this.openFile(RECORDS, tellInNewRecords)
    try {
      this.noticeOlderVersion(records)
      const history = this.openFile(HISTORY, (notice) => saveNotice(records, notice))
      return { records, history, notices: noticesIn(records) }
    } catch (error) {
      records.close()
      throw error
    }
  }

  private clearLeftovers(): void {
    for (const file of [RECORDS, HISTORY]) {
      for (const suffix of UNFINISHED) removeDatabase(`${pathOf(this.userData, file)}${suffix}`, this.patience)
    }
  }

  private isFirstStart(): boolean {
    const kept = readdirSync(this.userData).filter((name) => KEPT.test(name))
    return kept.length === 0 || (existsSync(this.firstStartMark) && kept.every((name) => name === HISTORY.name))
  }

  private importEverything(): void {
    const records = this.import(RECORDS)
    try {
      if (!existsSync(pathOf(this.userData, HISTORY))) this.importHistory()
      this.put(records.path, RECORDS)
    } finally {
      removeDatabase(records.path)
    }
  }

  private importHistory(): void {
    const { path } = this.import(HISTORY)
    writeFileSync(this.firstStartMark, '')
    this.put(path, HISTORY)
  }

  private import(file: DataFile): ReturnType<typeof importOldFiles> {
    return importOldFiles(this.userData, file, new Patience(this.waitMs))
  }

  private openFile(file: DataFile, tell: Tell): Database {
    const path = pathOf(this.userData, file)
    return explained('cannot-open', path, () => {
      if (!this.isUsable(path, file)) this.replace(path, file, tell)
      clearDamageMark(path)
      return this.patience.retry(() => this.connect(path, file), isDamage)
    })
  }

  private connect(path: string, file: DataFile): Database {
    const db = new Database(path)
    try {
      migrate(db, file.steps)
      assertCanSave(db)
      return db
    } catch (error) {
      db.close()
      throw error
    }
  }

  private isUsable(path: string, file: DataFile): boolean {
    if (!existsSync(path)) return false
    const usualCheck = file === RECORDS ? 'quick_check' : undefined
    const check = isMarkedDamaged(path) ? 'integrity_check' : usualCheck
    return this.patience.retry(() => isSound(path, file.steps, check), (error) => error instanceof NewerDatabaseError)
  }

  private replace(path: string, file: DataFile, tell: Tell): void {
    const { kind, path: newFile } = this.lastCopy(path, file) ?? this.importedAgain(file)
    const aside = `${path}.damaged-${Date.now()}`
    const damaged = existsSync(path) ? aside : undefined
    try {
      tell({ kind, file: file.name, damaged }, newFile)
      putInPlace(newFile, path, aside, this.patience)
    } finally {
      removeDatabase(newFile)
    }
    log.warn(`${file.name}: ${kind}; what was there is at ${damaged ?? 'no other place'}`)
  }

  private lastCopy(path: string, file: DataFile): Replacement | undefined {
    if (!existsSync(backupOf(path))) return undefined
    const copy = `${path}${RESTORING}`
    try {
      copyFile(backupOf(path), copy, this.patience)
      if (isSound(copy, file.steps, 'quick_check')) {
        finishFile(copy)
        return { kind: 'restored', path: copy }
      }
    } catch (error) {
      removeDatabase(copy)
      throw error
    }
    removeDatabase(copy)
    return undefined
  }

  private importedAgain(file: DataFile): Replacement {
    const { path, hasOldRecords } = this.import(file)
    return { kind: hasOldRecords ? 'imported-again' : 'started-new', path }
  }

  private put(newFile: string, file: DataFile): void {
    const path = pathOf(this.userData, file)
    putInPlace(newFile, path, `${path}.damaged-${Date.now()}`, this.patience)
  }

  private noticeOlderVersion(records: Database): void {
    records.transaction(() => {
      const since = olderVersionWorkedSince(records, this.userData)
      if (since !== undefined) saveNotice(records, { kind: 'older-version-worked', since, folder: this.userData })
    })
  }
}

export function openData(userData: string, waitMs: number = WAIT_MS): AppData {
  return new DataOpener(userData, waitMs).open()
}
