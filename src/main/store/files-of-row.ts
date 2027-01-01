// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readdirSync, rmdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const fileSafe = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '-')

export class FilesOfRow {
  private readonly folder: string

  public constructor(
    root: string,
    key: string,
    private readonly suffix: string
  ) {
    this.folder = join(root, fileSafe(key))
  }

  public nameOf(id: string): string {
    return fileSafe(id) + this.suffix
  }

  public path(name: string): string {
    return join(this.folder, name)
  }

  public pathToWrite(name: string): string {
    mkdirSync(this.folder, { recursive: true })
    return this.path(name)
  }

  public names(): string[] {
    return existsSync(this.folder) ? readdirSync(this.folder).filter((name) => name.includes(this.suffix)) : []
  }

  public keepOnly(kept: readonly string[]): void {
    for (const name of this.names()) if (!kept.includes(name)) rmSync(this.path(name), { force: true })
    if (existsSync(this.folder) && readdirSync(this.folder).length === 0) rmdirSync(this.folder)
  }
}
