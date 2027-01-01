// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduledTask } from '@shared/protocol'
import type { Database } from './database'
import { SqliteSavedRows } from './saved-rows'

export function countSchedulesFromNow(records: Database): void {
  const schedules = new SqliteSavedRows<ScheduledTask>(records, 'schedules')
  for (const task of schedules.all()) if (task.enabled) schedules.put(task.id, { ...task, enabledAt: Date.now() })
}
