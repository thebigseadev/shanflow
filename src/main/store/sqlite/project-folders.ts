// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'node:path'
import type { Database } from './database'
import { insertSql, projectFolderRow, type ProjectFolderKind } from './rows'

export type ProjectPathOf = (projectId: string) => string | undefined

function checkedId(projectId: string): string {
  if (!projectId || basename(projectId) !== projectId) throw new Error(`Not a project id: ${projectId}`)
  return projectId
}

const OF_PROJECT = 'WHERE kind = ? AND project_id = ?'

export class ProjectFolders {
  public constructor(
    private readonly db: Database,
    private readonly kind: ProjectFolderKind,
    private readonly tables: readonly string[],
    private readonly projectPath: ProjectPathOf
  ) {}

  public folder(projectId: string): string {
    return this.known(projectId) ?? checkedId(projectId)
  }

  public findAgain(projectId: string): void {
    const path = this.projectPath(checkedId(projectId))
    if (path === undefined || this.known(projectId) !== undefined) return
    const sql = 'SELECT project_id FROM project_folders WHERE kind = ? AND path = ? ORDER BY rowid LIMIT 1'
    const removed = this.db.get<{ project_id: string }>(sql, this.kind, path)
    if (removed) this.handOver(removed.project_id, projectId)
  }

  public keep(projectId: string): void {
    const row = projectFolderRow(this.kind, projectId, this.projectPath(projectId), projectId)
    const newPath = 'path = excluded.path WHERE excluded.path IS NOT NULL AND path IS NOT excluded.path'
    this.db.run(`${insertSql('project_folders', row)} ON CONFLICT DO UPDATE SET ${newPath}`, ...Object.values(row))
  }

  private known(projectId: string): string | undefined {
    return this.db.get<{ folder: string }>(`SELECT folder FROM project_folders ${OF_PROJECT}`, this.kind, projectId)?.folder
  }

  private handOver(from: string, to: string): void {
    this.db.transaction(() => {
      this.db.run(`UPDATE project_folders SET project_id = ? ${OF_PROJECT}`, to, this.kind, from)
      for (const table of this.tables) this.db.run(`UPDATE ${table} SET project_id = ? WHERE project_id = ?`, to, from)
    })
  }
}
