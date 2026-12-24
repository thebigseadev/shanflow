// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'

export class CappedDir {
  private readonly sizes = new Map<string, number>()
  private total = 0

  public constructor(
    private readonly dir: string,
    private readonly maxBytes: number
  ) {}

  public open(keep: (mtimeMs: number) => boolean): void {
    mkdirSync(this.dir, { recursive: true })
    this.sizes.clear()
    this.total = 0
    const files = readdirSync(this.dir).map((name) => ({ name, stat: statSync(join(this.dir, name)) }))
    for (const { name, stat } of files.sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs)) {
      if (keep(stat.mtimeMs)) this.track(name, stat.size)
      else rmSync(join(this.dir, name), { force: true })
    }
    this.evict()
  }

  public has(name: string): boolean {
    const size = this.sizes.get(name)
    if (size === undefined) return false
    this.track(name, size)
    return true
  }

  public read(name: string): string | null {
    if (!this.has(name)) return null
    try {
      return readFileSync(join(this.dir, name), 'utf8')
    } catch {
      return null
    }
  }

  public write(name: string, text: string): void {
    writeFileSync(join(this.dir, name), text)
    this.track(name, Buffer.byteLength(text))
    this.evict()
  }

  private track(name: string, size: number): void {
    this.total += size - (this.sizes.get(name) ?? 0)
    this.sizes.delete(name)
    this.sizes.set(name, size)
  }

  private evict(): void {
    for (const [name, size] of this.sizes) {
      if (this.total <= this.maxBytes) return
      rmSync(join(this.dir, name), { force: true })
      this.sizes.delete(name)
      this.total -= size
    }
  }
}
