// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'crypto'
import { rmSync } from 'fs'
import { readFile } from 'fs/promises'
import { basename, join } from 'path'
import type { ActionCard, AgentEvent, HistoryItem, HistoryPage } from '@shared/protocol'
import { CappedDir } from '../platform/capped-dir'
import { logger } from '../platform/logger'

const log = logger('tool-images')

export type Thumbnailer = (dataUrl: string) => string | null

const SHRINK_FROM = 64 * 1024
const THUMB_TTL_MS = 60 * 24 * 3600 * 1000
const LIMITS = { thumbBytes: 100 * 1024 * 1024, fullBytes: 256 * 1024 * 1024 }

const keyOf = (dataUrl: string): string => createHash('sha1').update(dataUrl).digest('hex')
const yieldTurn = (): Promise<void> => new Promise((r) => setImmediate(r))

function attempt(step: 'clear' | 'read' | 'save', dir: string, run: () => void): boolean {
  try {
    run()
    return true
  } catch (err) {
    log.warn(`couldn't ${step} ${basename(dir)}: ${(err as NodeJS.ErrnoException).code}`)
    return false
  }
}

export class ToolImages {
  private readonly thumbs: CappedDir
  private readonly fulls: CappedDir

  public constructor(
    private readonly thumbnail: Thumbnailer,
    private readonly dirs: { thumbDir: string; fullDir: string },
    { limits = LIMITS }: { limits?: typeof LIMITS } = {}
  ) {
    this.thumbs = new CappedDir(dirs.thumbDir, limits.thumbBytes)
    this.fulls = new CappedDir(dirs.fullDir, limits.fullBytes)
  }

  public open(): void {
    const { fullDir, thumbDir } = this.dirs
    attempt('clear', fullDir, () => rmSync(fullDir, { recursive: true, force: true }))
    attempt('read', fullDir, () => this.fulls.open(() => true))
    attempt('read', thumbDir, () => this.thumbs.open((madeAt) => Date.now() - madeAt <= THUMB_TTL_MS))
  }

  public async full(key: string): Promise<string | null> {
    if (!/^[0-9a-f]{40}$/.test(key)) return null
    return readFile(join(this.dirs.fullDir, key), 'utf8').catch(() => null)
  }

  public card(card: ActionCard): ActionCard {
    if (!card.images?.length || card.seat === 'image' || card.imageKeys) return card
    const keys: string[] = []
    const images = card.images.map((src) => {
      const thumb = this.shrink(src)
      keys.push(thumb ? thumb.key : '')
      return thumb ? thumb.src : src
    })
    return keys.some(Boolean) ? { ...card, images, imageKeys: keys } : card
  }

  public async page(page: HistoryPage): Promise<HistoryPage> {
    return { ...page, items: await this.items(page.items) }
  }

  public async items(items: HistoryItem[]): Promise<HistoryItem[]> {
    const out: HistoryItem[] = []
    for (const it of items) {
      if (it.kind !== 'action' || !it.card.images?.length) {
        out.push(it)
        continue
      }
      out.push({ ...it, card: this.card(it.card) })
      await yieldTurn()
    }
    return out
  }

  public event(event: AgentEvent): AgentEvent {
    if (event.type === 'action.updated' && event.images?.length && !event.imageKeys) {
      const card = this.card({ images: event.images } as ActionCard)
      return card.imageKeys ? { ...event, images: card.images ?? event.images, imageKeys: card.imageKeys } : event
    }
    if (event.type === 'action.started' && event.action.images?.length) return { ...event, action: this.card(event.action) }
    return event
  }

  private shrink(src: string): { src: string; key: string } | null {
    if (src.length < SHRINK_FROM || !src.startsWith('data:image/')) return null
    const key = keyOf(src)
    const kept = this.thumbs.read(key)
    const thumb = kept ?? this.thumbnail(src)
    if (thumb === null) return null
    const saved =
      (kept !== null || attempt('save', this.dirs.thumbDir, () => this.thumbs.write(key, thumb))) &&
      (this.fulls.has(key) || attempt('save', this.dirs.fullDir, () => this.fulls.write(key, src)))
    return saved ? { src: thumb, key } : null
  }
}
