// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, rmSync, writeFileSync } from 'node:fs'

const CORRUPT = 11
const NOT_A_DATABASE = 26
const FULL = 13
const NO_ROOM_FOR_SHARED_MEMORY = 4874

const extendedCode = (error: unknown): number => (error as { errcode?: number } | undefined)?.errcode ?? 0
const sqliteCode = (error: unknown): number => extendedCode(error) & 255

export const isDamage = (error: unknown): boolean => [CORRUPT, NOT_A_DATABASE].includes(sqliteCode(error))

export const isDiskFull = (error: unknown): boolean =>
  sqliteCode(error) === FULL || extendedCode(error) === NO_ROOM_FOR_SHARED_MEMORY || (error as NodeJS.ErrnoException | undefined)?.code === 'ENOSPC'

const markOf = (file: string): string => `${file}.damaged`

export function markDamaged(file: string): void {
  try {
    writeFileSync(markOf(file), '')
  } catch {}
}

export const isMarkedDamaged = (file: string): boolean => existsSync(markOf(file))

export const clearDamageMark = (file: string): void => rmSync(markOf(file), { force: true })
