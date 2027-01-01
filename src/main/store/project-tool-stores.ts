// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import type { Ports } from '../ports'
import { SqliteBoardStore } from './sqlite/board-store'
import type { Database } from './sqlite/database'
import type { ProjectPathOf } from './sqlite/project-folders'
import { SqliteSessionMapStore } from './sqlite/session-map-store'

export const projectToolStores = (records: Database, userData: string, projectPath: ProjectPathOf): Required<Pick<Ports, 'boards' | 'sessionMaps'>> => ({
  boards: new SqliteBoardStore(records, join(userData, 'boards'), projectPath),
  sessionMaps: new SqliteSessionMapStore(records, projectPath)
})
