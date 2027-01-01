// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Database } from './database'

const KEYED_TABLES = [
  'projects',
  'sessions',
  'session_groups',
  'workspaces',
  'project_links',
  'permission_policies',
  'browser_site_grants',
  'hidden_agent_sessions',
  'worktrees',
  'schedules',
  'smart_runs',
  'drafts'
] as const

export type KeyedTable = (typeof KEYED_TABLES)[number]

const keyedTable = (name: string): string => `CREATE TABLE ${name} (key TEXT PRIMARY KEY, data TEXT NOT NULL);`

export const RECORDS_STEPS: readonly string[] = [
  `${KEYED_TABLES.map(keyedTable).join('\n')}
  CREATE TABLE saved_values (name TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE project_folders (kind TEXT, project_id TEXT, path TEXT, folder TEXT NOT NULL, PRIMARY KEY (kind, project_id));
  CREATE TABLE boards (project_id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE board_items (project_id TEXT, item_id TEXT, position INTEGER, data TEXT NOT NULL, PRIMARY KEY (project_id, item_id));
  CREATE TABLE board_history (id INTEGER PRIMARY KEY, project_id TEXT, item_id TEXT, data TEXT NOT NULL);
  CREATE INDEX board_history_of_item ON board_history (project_id, item_id, id);
  CREATE TABLE session_maps (project_id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE queued_messages (session_id TEXT, position INTEGER, data TEXT NOT NULL, PRIMARY KEY (session_id, position));`
]

export const HISTORY_STEPS: readonly string[] = [
  `CREATE TABLE messages (a TEXT, b TEXT, sent_at INTEGER, auto INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (a, b, sent_at));
  CREATE INDEX messages_by_time ON messages (sent_at);
  CREATE INDEX messages_by_second ON messages (b);
  CREATE TABLE timeline_points (
    id INTEGER PRIMARY KEY, project_id TEXT, point_id TEXT, at INTEGER, bytes INTEGER, summary TEXT NOT NULL, data TEXT NOT NULL
  );
  CREATE INDEX timeline_points_of_project ON timeline_points (project_id, id, bytes);
  CREATE INDEX timeline_points_by_point ON timeline_points (project_id, point_id);
  CREATE TABLE timeline_glosses (project_id TEXT, point_id TEXT, data TEXT NOT NULL, PRIMARY KEY (project_id, point_id));
  CREATE TABLE session_records (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL);
  CREATE INDEX session_records_of_key ON session_records (kind, key, id);`
]

export class NewerDatabaseError extends Error {
  public constructor(public readonly file: string) {
    super(`${file} was saved by a newer version of the app`)
  }
}

export const versionOf = (db: Database): number => db.get<{ user_version: number }>('PRAGMA user_version')!.user_version

export function refuseNewer(db: Database, steps: readonly string[]): void {
  if (versionOf(db) > steps.length) throw new NewerDatabaseError(db.file)
}

export const assertCanSave = (db: Database): void => db.exec(`PRAGMA user_version = ${versionOf(db)}`)

export function migrate(db: Database, steps: readonly string[]): void {
  refuseNewer(db, steps)
  for (let version = versionOf(db); version < steps.length; version++) {
    db.transaction(() => {
      db.exec(steps[version]!)
      db.exec(`PRAGMA user_version = ${version + 1}`)
    })
  }
}
