// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PromptImage } from '@shared/protocol'
import type { SessionRecords } from '../ports'
import type { LedgerEntry, LedgerKind } from './item-ids'

export interface LedgerFile {
  entries: LedgerEntry[]
  earlier?: string[] | undefined
  cwd?: string | undefined
}

export const mediaDir = (saveDir: string, cid: string): string => join(saveDir, `${cid}.media`)

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

export class PromptLedger {
  private readonly pending: LedgerEntry[] = []

  public constructor(
    private readonly records: SessionRecords,
    private readonly saveDir: string,
    public readonly cid: string
  ) {}

  public entries(): readonly LedgerEntry[] {
    return this.read().entries
  }

  public earlier(): readonly string[] {
    return this.read().earlier ?? []
  }

  public cwd(): string {
    return this.read().cwd ?? ''
  }

  public ranIn(cwd: string): void {
    const file = this.read()
    if (file.cwd === cwd) return
    file.cwd = cwd
    this.write(file)
  }

  public mint(kind: LedgerKind, turnId: string, opts: { images?: readonly PromptImage[] | undefined } & Pick<LedgerEntry, 'clientMsgId' | 'commandsUnasked' | 'folderNotAdded'> = {}): LedgerEntry {
    const anchor = randomUUID()
    const images = opts.images?.length ? this.copyImages(anchor, opts.images) : undefined
    const entry: LedgerEntry = { anchor, kind, turnId, ...(opts.clientMsgId ? { clientMsgId: opts.clientMsgId } : {}), ...(images ? { images } : {}), ...(opts.commandsUnasked ? { commandsUnasked: opts.commandsUnasked } : {}), ...(opts.folderNotAdded ? { folderNotAdded: true } : {}) }
    this.pending.push(entry)
    return entry
  }

  public adopt(entries: readonly LedgerEntry[], cwd: string): void {
    const file = this.read()
    file.entries = [...entries, ...file.entries]
    file.cwd ??= cwd
    this.write(file)
  }

  public commit(): LedgerEntry | undefined {
    const entry = this.pending.shift()
    if (!entry) return undefined
    const file = this.read()
    file.entries.push(entry)
    this.write(file)
    return entry
  }

  public settle(turnId: string): void {
    const kept = this.pending.filter((e) => e.kind === 'steer' || e.turnId !== turnId)
    this.pending.splice(0, this.pending.length, ...kept)
  }

  public pendingCount(): number {
    return this.pending.length
  }

  public addEarlier(cid: string): void {
    const file = this.read()
    file.earlier = [...new Set([...(file.earlier ?? []), cid])]
    this.write(file)
  }

  public dropEarlier(cid: string): void {
    const file = this.read()
    file.earlier = (file.earlier ?? []).filter((c) => c !== cid)
    this.write(file)
  }

  public imageUrls(entry: LedgerEntry): string[] {
    return (entry.images ?? []).flatMap((name) => {
      try {
        const ext = name.split('.').pop() ?? 'png'
        const mime = Object.entries(EXT).find(([, e]) => e === ext)?.[0] ?? 'image/png'
        return [`data:${mime};base64,${readFileSync(join(mediaDir(this.saveDir, this.cid), name)).toString('base64')}`]
      } catch {
        return []
      }
    })
  }

  private copyImages(anchor: string, images: readonly PromptImage[]): string[] {
    const dir = mediaDir(this.saveDir, this.cid)
    mkdirSync(dir, { recursive: true })
    return images.map((img, n) => {
      const name = `prompt-${anchor}-${n}.${EXT[img.mediaType] ?? 'png'}`
      writeFileSync(join(dir, name), Buffer.from(img.data, 'base64'))
      return name
    })
  }

  private read(): LedgerFile {
    return (this.records.list('agy-prompts', this.cid).records.at(-1) as LedgerFile | undefined) ?? { entries: [] }
  }

  private write(file: LedgerFile): void {
    this.records.replace('agy-prompts', this.cid, file)
  }
}

export class PromptLedgers {
  private readonly ledgers = new Map<string, PromptLedger>()

  public constructor(
    private readonly records: SessionRecords,
    private readonly saveDir: string
  ) {}

  public of(cid: string): PromptLedger {
    let ledger = this.ledgers.get(cid)
    if (!ledger) {
      ledger = new PromptLedger(this.records, this.saveDir, cid)
      this.ledgers.set(cid, ledger)
    }
    return ledger
  }

  public create(cid: string, file: LedgerFile): void {
    this.records.replace('agy-prompts', cid, file)
  }

  public delete(cid: string): void {
    this.records.delete('agy-prompts', cid)
    this.ledgers.delete(cid)
  }

  public deleteMedia(cid: string): void {
    rmSync(mediaDir(this.saveDir, cid), { recursive: true, force: true })
  }
}
