// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { UsageCountMetric } from '@shared/protocol'
import { dayKey } from '../analytics/usage-day'
import type { UsageCounter } from '../ports'
import type { DeviceRecord } from './devices'

export type PhoneCount = (metric: Extract<UsageCountMetric, `phone.${string}`>) => void

export function phoneCounter(usage: Pick<UsageCounter, 'count'> | undefined, log: (line: string) => void): PhoneCount {
  return (metric) => {
    try {
      usage?.count(metric)
    } catch {
      log(`${metric} not counted`)
    }
  }
}

export const firstSeenToday = (device: DeviceRecord, now: number): boolean => dayKey(device.lastSeenAt) !== dayKey(now)
