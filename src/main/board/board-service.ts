// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  Board, BoardActor, BoardAnswerImage, BoardApplyResult, BoardCommand, BoardEvent, BoardHistoryLine, BoardImage, BoardImageFile
} from '@shared/protocol'
import { boardItemByNumber } from '@shared/board/board-read'
import { applyBoardCommand, type BoardReviewEnded } from '@shared/board/board-rules'
import type { BoardStore } from '../ports/board-store'

export interface BoardServiceDeps {
  readonly store: BoardStore
  emit(event: BoardEvent): void
  readonly onReviewEnded?: ((projectId: string, ended: BoardReviewEnded, images: BoardImageFile[]) => string | undefined) | undefined
  readonly now?: (() => number) | undefined
  readonly newId?: (() => string) | undefined
}

export class BoardService {
  private readonly boards = new Map<string, Board>()
  private readonly now: () => number
  private readonly newId: () => string

  public constructor(private readonly deps: BoardServiceDeps) {
    this.now = deps.now ?? Date.now
    this.newId = deps.newId ?? (() => crypto.randomUUID())
  }

  public get(projectId: string): Board {
    const loaded = this.boards.get(projectId)
    if (loaded) return loaded
    const board = this.deps.store.load(projectId)
    this.boards.set(projectId, board)
    return board
  }

  public isOn(projectId: string): boolean {
    return this.get(projectId).on
  }

  public history(projectId: string, itemId: string, limit?: number): BoardHistoryLine[] {
    return this.deps.store.readHistory(projectId, itemId, limit)
  }

  public images(projectId: string, itemNumber: number): BoardImageFile[] {
    const item = boardItemByNumber(this.get(projectId), itemNumber)
    const records = item ? Object.values(item.stages) : []
    const answers = records.flatMap(({ sentBack, replies = [] }) => [...sentBack, ...replies])
    return item ? this.imageFiles(projectId, item.id, answers.flatMap(({ images = [] }) => images)) : []
  }

  public apply(actor: BoardActor, projectId: string, command: BoardCommand, added: readonly BoardAnswerImage[] = []): BoardApplyResult {
    const board = this.get(projectId)
    const answers = command.op === 'reply' || command.op === 'send_back' ? boardItemByNumber(board, command.itemNumber) : undefined
    const images = answers && this.deps.store.saveImages(projectId, answers.id, added)
    const ruling = applyBoardCommand(board, actor, command, { at: this.now(), newId: this.newId(), images })
    if ('refused' in ruling) {
      if (answers) this.deps.store.deleteImages(projectId, answers.id, images)
      return { ok: false, refusal: ruling.refused }
    }
    this.deps.store.save(projectId, ruling.board)
    this.boards.set(projectId, ruling.board)
    if (ruling.change.kind === 'removed') this.deps.store.deleteImages(projectId, ruling.change.itemId)
    const files = answers ? this.imageFiles(projectId, answers.id, images) : []
    const told = ruling.reviewEnded && this.deps.onReviewEnded?.(projectId, ruling.reviewEnded, files)
    const lines = told ? ruling.lines.map((line, i) => (i === 0 ? { ...line, action: `${line.action} · told ${told}` } : line)) : ruling.lines
    if (lines.length > 0) this.deps.store.appendHistory(projectId, lines)
    this.deps.emit({ type: 'board.changed', projectId, change: ruling.change })
    return ruling.itemNumber === undefined ? { ok: true } : { ok: true, itemNumber: ruling.itemNumber }
  }

  private imageFiles(projectId: string, itemId: string, images: readonly BoardImage[] = []): BoardImageFile[] {
    return images.map(({ name, file }) => ({ file, name, path: this.deps.store.imagePath(projectId, itemId, file) }))
  }
}
