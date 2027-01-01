// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMapStore, StoredSessionMap } from '../../ports'
import type { Database } from './database'
import { ProjectFolders, type ProjectPathOf } from './project-folders'
import { sessionMapRow, upsertSql } from './rows'
import { isSessionMap, keepUnreadable, readAs } from './stored-shapes'

export class SqliteSessionMapStore implements SessionMapStore {
  private readonly folders: ProjectFolders

  public constructor(
    private readonly db: Database,
    projectPath: ProjectPathOf = () => undefined
  ) {
    this.folders = new ProjectFolders(db, 'session-maps', ['session_maps'], projectPath)
  }

  public load(projectId: string): StoredSessionMap | undefined {
    this.folders.findAgain(projectId)
    const row = this.db.get<{ data: string }>('SELECT data FROM session_maps WHERE project_id = ?', projectId)
    if (!row) return undefined
    const map = readAs(row.data, isSessionMap)
    if (!map) this.setAside(projectId, row.data)
    return map
  }

  public save(projectId: string, map: StoredSessionMap): void {
    const row = sessionMapRow(projectId, map)
    this.db.transaction(() => {
      this.folders.keep(projectId)
      this.db.run(upsertSql('session_maps', row), ...Object.values(row))
    })
  }

  private setAside(projectId: string, text: string): void {
    this.db.transaction(() => {
      keepUnreadable(this.db, `session map ${projectId}`, text)
      this.db.run('DELETE FROM session_maps WHERE project_id = ?', projectId)
    })
  }
}
