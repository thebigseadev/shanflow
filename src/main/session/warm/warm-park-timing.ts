// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { totalmem } from 'node:os'

export const PARK_TTL_MS = 3_600_000
export const PARK_LINGER_MS = 5 * 60_000
export const OLD_LOGIN_RECHECK_MS = 1000
export const WARM_NOTICE_MS = 15 * 60_000
export const WARM_MARGIN_MS = 5 * 60_000
export const EXPIRED_ROSTER_MAX_IDLE_MS = 24 * 3_600_000
export const maxParkedRuns = (memBytes: number): number => (memBytes >= 20 * 2 ** 30 ? 25 : 15)
export const MAX_PARKED_RUNS = maxParkedRuns(totalmem())
export const EVICT_FREE_MIN_IDLE_MS = 10 * 60_000

export const PLAN_RESET_GRACE_MS = 60_000
