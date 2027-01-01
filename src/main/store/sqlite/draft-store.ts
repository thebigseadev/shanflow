// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readFile } from 'node:fs/promises'
import type { DraftSave } from '@shared/protocol'
import { stageAtomicWrite } from '../../platform/atomic-write'
import { logger } from '../../platform/logger'
import type { DraftStore, StoredDraft } from '../../ports'
import { FilesOfRow } from '../files-of-row'
import type { Database } from './database'
import { decoded, draftRow, upsertSql } from './rows'

const log = logger('draft-store')

const PART = '.part'

const codeOf = (e: unknown): string => (e as NodeJS.ErrnoException).code ?? (e as Error).name

export class SqliteDraftStore implements DraftStore {
  private last: Promise<void> = Promise.resolve()
  private unfinished = 0
  private readonly forgets = new Map<string, number>()

  public constructor(
    private readonly db: Database,
    private readonly root: string
  ) {}

  public async load(): Promise<StoredDraft[]> {
    await this.last
    const rows = this.db.all<{ key: string; data: string }>('SELECT key, data FROM drafts ORDER BY rowid')
    return (await Promise.all(rows.map(({ key, data }) => this.read(key, data)))).flat()
  }

  public save(key: string, draft: DraftSave): Promise<void> {
    const forgets = this.forgets.get(key)
    return this.next(() => this.write(key, draft, () => this.forgets.get(key) === forgets))
  }

  public forget(key: string): void {
    this.forgets.set(key, (this.forgets.get(key) ?? 0) + 1)
    void this.next(async () => this.files(key).keepOnly([])).catch(() => undefined)
    this.db.run('DELETE FROM drafts WHERE key = ?', key)
  }

  public saving(): Promise<void> | undefined {
    return this.unfinished > 0 ? this.last : undefined
  }

  private next(work: () => Promise<void>): Promise<void> {
    this.unfinished++
    const done = this.last.then(work).finally(() => this.unfinished--)
    this.last = done.catch((e: unknown) => log.warn(`write failed: ${codeOf(e)}`))
    return done
  }

  private async write(key: string, { body, parts, keep, files }: DraftSave, wanted: () => boolean): Promise<void> {
    if (!wanted()) return
    const partFiles = this.files(key)
    for (const [id, text] of Object.entries(parts)) {
      const staged = await stageAtomicWrite(partFiles.pathToWrite(partFiles.nameOf(id)), text)
      if (!wanted()) return staged.discard()
      staged.commit()
    }
    const row = draftRow({ key, body, files })
    this.db.run(upsertSql('drafts', row), ...Object.values(row))
    partFiles.keepOnly(keep.map((id) => partFiles.nameOf(id)))
  }

  private async read(key: string, data: string): Promise<StoredDraft[]> {
    const draft = decoded<Omit<StoredDraft, 'parts'> | null>(`draft ${key}`, data)
    if (!Array.isArray(draft?.files)) return []
    const { body, files } = draft
    return [{ key, body, files, parts: await this.parts(key) }]
  }

  private async parts(key: string): Promise<Record<string, string>> {
    const files = this.files(key)
    const names = files.names().filter((name) => name.endsWith(PART))
    const texts = await Promise.all(names.map((name) => this.partText(files.path(name))))
    return Object.fromEntries(names.flatMap((name, i) => (texts[i] === undefined ? [] : [[name.slice(0, -PART.length), texts[i]]])))
  }

  private async partText(path: string): Promise<string | undefined> {
    try {
      return await readFile(path, 'utf8')
    } catch (e) {
      log.warn(`a part of a draft can't be read: ${codeOf(e)}`)
      return undefined
    }
  }

  private files(key: string): FilesOfRow {
    return new FilesOfRow(this.root, key, PART)
  }
}
