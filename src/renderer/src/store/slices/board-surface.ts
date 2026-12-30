// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardAnswerImage, BoardApplyResult, BoardCommand, InAppPlacement, ProjectId } from '@shared/protocol'
import { boardDocked, boardOnScreen } from '../dock-visibility'
import { keepOpen } from '../keep-open'
import { registerToolSlot } from '../tool-slot'
import { toolInWindow } from '../tool-scope'
import type { State } from '../types'
import { trace } from '../../components/lib/trace'
import type { PlacementMode } from '../../components/lib/placement/mode'
import { NO_BOARD_FILTER, boardFilterWith, type BoardFilter } from '../../components/board/board-filter'
import { linkedBoardItem } from '../../components/board/board-act'
import type { Slice, StoreGet } from './kit'

const log = trace('store')
const api = window.api

export type BoardOverlay = 'float' | 'full'

export interface BoardFormAt {
  readonly x: number
  readonly y: number
  readonly fromKeyboard?: boolean
}

export type BoardForm =
  | { kind: 'edit' | 'block' | 'hold' | 'cancel' | 'skip' | 'note'; itemNumber: number; at: BoardFormAt; stageId?: string | undefined }
  | { kind: 'finish'; itemNumber: number; toStageId: string; toTopicId?: string | null | undefined; at: BoardFormAt }
  | { kind: 'delete'; itemNumber: number }
  | { kind: 'edit_topic'; topicId: string; at: BoardFormAt }
  | { kind: 'delete_topic'; topicId: string }
  | { kind: 'off' }

export interface BoardSurfaceSlice {
  boardAt: BoardOverlay | null
  boardItemOpen: number | null
  boardFilter: BoardFilter
  boardForm: BoardForm | null
  boardNotice: string | null

  setBoardAt(at: BoardOverlay | null): void
  toggleBoardFacet(): void
  placeBoard(m: PlacementMode): void
  closeBoard(): void
  openBoardItem(itemNumber: number | null): void
  showBoardItem(itemNumber: number): void
  setBoardFilter(patch: Partial<BoardFilter>): void
  setBoardForm(form: BoardForm | null): void
  clearBoardNotice(): void
  askBoard(command: BoardCommand, images?: BoardAnswerImage[]): Promise<BoardApplyResult | undefined>
  actOnBoard(command: BoardCommand): Promise<boolean>
}

export const boardProjectId = (s: Pick<State, 'sessions' | 'activeId'>): ProjectId | null =>
  s.sessions.find((x) => x.id === s.activeId)?.projectId ?? null

function showBoardAt(s: State, at: InAppPlacement): void {
  if (at === 'dock') {
    s.setBoardAt(null)
    return s.revealFacet('board')
  }
  if (boardDocked(s)) s.toggleDockCollapsed()
  s.showSide()
  s.setBoardAt(at)
}

function hideBoard(s: State): void {
  s.setBoardAt(null)
  if (boardDocked(s)) s.toggleDockCollapsed()
}

registerToolSlot('board', { show: showBoardAt, hide: hideBoard })

function answerOpenRequest(get: StoreGet): void {
  const s = get()
  const request = s.boardOpenRequest!
  s.clearBoardOpenRequest()
  if (request.projectId !== boardProjectId(s)) return
  log('board.open', { itemNumber: request.itemNumber })
  if (!boardOnScreen(s)) s.summonTool('board')
  if (request.itemNumber !== undefined) get().showBoardItem(request.itemNumber)
}

function loadActiveBoard(get: StoreGet): void {
  const s = get()
  const projectId = boardProjectId(s)
  if (projectId && !s.boards[projectId]) void s.loadBoard(projectId)
}

const FRESH_SURFACE = { boardItemOpen: null, boardFilter: NO_BOARD_FILTER, boardNotice: null, boardForm: null } as const

export const createBoardSurfaceSlice: Slice<BoardSurfaceSlice> = (set, get, store) => {
  keepOpen(store, boardProjectId, FRESH_SURFACE, ({ boardItemOpen, boardFilter }) => ({ boardItemOpen, boardFilter }))
  store.subscribe((s, prev) => {
    if (s.boardOpenRequest && s.boardOpenRequest !== prev.boardOpenRequest) answerOpenRequest(get)
    if (s.activeId !== prev.activeId) loadActiveBoard(get)
  })
  return {
    boardAt: null,
    boardItemOpen: null,
    boardFilter: NO_BOARD_FILTER,
    boardForm: null,
    boardNotice: null,

    setBoardAt: (boardAt) => {
      if (get().boardAt !== boardAt) set({ boardAt })
    },
    toggleBoardFacet: () => {
      const s = get()
      if (s.pressHeldTool('board')) return
      const onBoard = boardOnScreen({ ...s, sideHidden: false })
      if (onBoard && s.sideHidden) return s.showSide()
      log('board.toggle', { action: onBoard ? 'close' : 'open' })
      if (onBoard) s.dismissTool('board')
      else s.summonTool('board')
    },
    placeBoard: (m) => {
      log('board.place', { to: m })
      if (m === 'window') void get().placeToolWindow('board')
      else if (m === 'float' || m === 'full') get().summonTool('board', m)
      else get().summonTool('board', 'dock')
    },
    closeBoard: () => {
      log('board.close')
      get().dismissTool('board')
    },
    showBoardItem: (itemNumber) => {
      const s = get()
      const projectId = boardProjectId(s)
      if (projectId && toolInWindow(s, 'board')) return void api.openBoardInWindow(projectId, { itemNumber })
      if (!boardOnScreen(s)) s.summonTool('board')
      set(linkedBoardItem(s.boards[projectId ?? ''], s.boardFilter, itemNumber))
    },
    openBoardItem: (boardItemOpen) => set({ boardItemOpen, boardNotice: null }),
    setBoardFilter: (patch) => set({ boardFilter: boardFilterWith(get().boardFilter, patch) }),
    setBoardForm: (boardForm) => set({ boardForm }),
    clearBoardNotice: () => set({ boardNotice: null }),
    askBoard: async (command, images) => {
      set({ boardNotice: null })
      const projectId = boardProjectId(get())
      return projectId ? get().applyBoardCommand(projectId, command, images) : undefined
    },
    actOnBoard: async (command) => {
      const result = await get().askBoard(command)
      if (result && !result.ok) set({ boardNotice: result.refusal.message })
      return !!result?.ok
    }
  }
}
