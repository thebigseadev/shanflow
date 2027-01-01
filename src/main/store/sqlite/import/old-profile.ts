// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { logger } from '../../../platform/logger'
import type { Patience } from '../patience'
import { reasonOf, StorageError } from '../storage-error'

const log = logger('storage')

export type WhenUnreadable = 'fail' | 'skip'

export interface OldFile {
  id: string
  path: string
}

const isMissing = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes(String((error as NodeJS.ErrnoException).code))

function readEnd(path: string, bytes: number): Buffer {
  const fd = openSync(path, 'r')
  try {
    const end = Buffer.alloc(bytes)
    return end.subarray(0, readSync(fd, end, 0, bytes, statSync(path).size - bytes))
  } finally {
    closeSync(fd)
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export class OldProfile {
  public constructor(
    public readonly root: string,
    private readonly patience: Patience,
    private readonly whenUnreadable: WhenUnreadable,
    private readonly skipped = new Map<string, number>()
  ) {}

  public skippingUnreadable(): OldProfile {
    return new OldProfile(this.root, this.patience, 'skip', this.skipped)
  }

  public path(...parts: string[]): string {
    return join(this.root, ...parts)
  }

  public files(folder: string, pattern: RegExp): OldFile[] {
    const names = this.read(folder, () => readdirSync(folder)) ?? []
    return names.flatMap((name) => {
      const id = pattern.exec(name)?.[1]
      return id === undefined ? [] : [{ id, path: join(folder, name) }]
    })
  }

  public text(path: string): string | undefined {
    return this.read(path, () => readFileSync(path, 'utf8'))
  }

  public linesWithin(path: string, cap: number, keptBytes: number): string[] {
    const text = this.read(path, () => {
      if (statSync(path).size <= cap) return readFileSync(path, 'utf8')
      const end = readEnd(path, keptBytes)
      return end.toString('utf8', end.indexOf('\n') + 1)
    })
    return text === undefined ? [] : linesOf(text)
  }

  public json(path: string): unknown {
    const text = this.text(path)
    return text === undefined ? undefined : this.attempt(path, () => JSON.parse(text) as unknown)
  }

  public recordLines(path: string): string[] {
    return linesOf(this.text(path) ?? '').filter((line) => this.attempt(path, () => this.recordIn(line)) !== undefined)
  }

  public recordIn(line: string): Record<string, unknown> {
    const value: unknown = JSON.parse(line)
    if (!isRecord(value)) throw new Error('not a record')
    return value
  }

  public attempt<T>(path: string, make: () => T): T | undefined {
    try {
      return make()
    } catch {
      this.skip(path)
      return undefined
    }
  }

  public skip(path: string): void {
    this.skipped.set(path, (this.skipped.get(path) ?? 0) + 1)
  }

  public logSkipped(): void {
    for (const [path, count] of this.skipped) log.warn(`${relative(this.root, path)}: ${count} record(s) skipped`)
  }

  private read<T>(path: string, work: () => T): T | undefined {
    try {
      return this.patience.retry(work, isMissing)
    } catch (error) {
      if (isMissing(error)) return undefined
      if (this.whenUnreadable === 'fail') throw new StorageError('import-failed', path, reasonOf(error), error)
      log.error(`${path} can't be read and is left out: ${reasonOf(error)}`)
      return undefined
    }
  }
}

const linesOf = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean)
