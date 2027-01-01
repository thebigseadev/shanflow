// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import type { Ports } from '../ports'
import type { Database } from './sqlite/database'
import { SqliteDraftStore } from './sqlite/draft-store'
import { SqliteQueueStore } from './sqlite/queue-store'

export const unsentStores = (records: Database, userData: string): Required<Pick<Ports, 'queues' | 'drafts'>> => ({
  queues: new SqliteQueueStore(records, join(userData, 'queued-messages')),
  drafts: new SqliteDraftStore(records, join(userData, 'unsent-drafts'))
})
