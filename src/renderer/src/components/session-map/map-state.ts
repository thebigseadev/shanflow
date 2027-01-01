// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  Session,
  SessionMap,
  SessionMapCallNote,
  SessionMapCommand,
  SessionMapCounts,
  SessionMapEvent,
  SessionMapPlacement,
  SessionMapPoint,
  SessionMapTarget,
  SessionMapView
} from '@shared/protocol'
import type { SessionMapTotals } from '@shared/session-map/map-counts'
import type { MapFilter, MapPair } from '@shared/session-map/map-pairs'
import type { GuidelineSaid } from '@shared/session-map/map-rules'
import type { MenuPos } from '../sidebar/RailMenu'
import type { Size } from './geometry/shapes'

export type MapSelection =
  | { kind: 'box'; sessionId: string }
  | { kind: 'pair'; a: string; b: string }
  | { kind: 'edit'; from: string; to: string }

export interface MapDrawing {
  readonly from: string | null
}

export interface MapSpotlight {
  readonly sessionIds: readonly string[]
  readonly pairs: readonly (readonly [string, string])[]
}

export interface MapNoticeAt {
  readonly text: string
  readonly action?: 'undo' | 'cancel' | undefined
}

export interface MapMenuAt {
  readonly sessionId: string
  readonly pos: MenuPos
}

export type MapSession = Pick<Session, 'id' | 'title' | 'projectId' | 'archived' | 'parentId'>

export interface MapCanvasControls {
  zoom(step: 'in' | 'out'): void
  fit(): void
  showHub(): void
  reveal(sessionId: string): void
  seek(sessionIds: ReadonlySet<string> | null): void
  frame(panel: Size): { left: number; top: number }
  unframe(): void
}

export type MapWay = 'left' | 'right' | 'up' | 'down'

export interface MapLook {
  readonly zoom: number
  readonly hubWay: MapWay | null
}

export interface MapSource {
  readonly projectId: string | null
  readonly map: SessionMap | null
  readonly counts: SessionMapCounts | null
  readonly sessions: readonly MapSession[]
}

export interface MapDerived {
  readonly shown: SessionMap
  readonly pairs: readonly MapPair[]
  readonly totals: SessionMapTotals | null
  readonly ranking: readonly string[]
  readonly hub: string | null
}

export interface MapTargetAt {
  readonly projectId: string
  readonly target: SessionMapTarget
}

export interface MapUi {
  readonly open: boolean
  readonly placement: SessionMapPlacement
  readonly views: Partial<Record<SessionMapPlacement, SessionMapView>>
  readonly refits: number
  readonly filter: MapFilter
  readonly withoutHub: boolean
  readonly query: string
  readonly selected: MapSelection | null
  readonly drawing: MapDrawing | null
  readonly spotlight: MapSpotlight | null
  readonly notice: MapNoticeAt | null
  readonly picker: boolean
  readonly keys: boolean
  readonly menu: MapMenuAt | null
  readonly canvas: MapCanvasControls | null
  readonly look: MapLook
  readonly waitingTarget: MapTargetAt | null
  readonly lastCalls: Readonly<Record<string, SessionMapCallNote>>
}

export interface MapOpening {
  openMap(projectId: string, placement: SessionMapPlacement): Promise<void>
  closeMap(): void
  setSessions(sessions: readonly Session[]): void
  changed(e: Pick<SessionMapEvent, 'projectId' | 'map' | 'call'>): void
  showTarget(projectId: string, target: SessionMapTarget): void
  setCanvas(canvas: MapCanvasControls | null): void
  setLook(look: MapLook): void
  saveView(view: SessionMapView): void
  forgetViews(): void
}

export interface MapPicking {
  selectBox(sessionId: string): void
  selectPair(a: string, b: string): void
  editGuideline(from: string, to: string): void
  closePanel(): void
  setFilter(filter: MapFilter): void
  setWithoutHub(on: boolean): void
  setQuery(query: string): void
  beginDrawing(from?: string): void
  pickBox(sessionId: string): void
  setPicker(open: boolean): void
  setKeys(open: boolean): void
  setMenu(menu: MapMenuAt | null): void
  clearNotice(): void
  clearAll(): void
  stepBack(): boolean
}

export interface MapActing {
  apply(commands: SessionMapCommand[]): Promise<boolean>
  undo(): Promise<void>
  arrange(): Promise<void>
  addBusiest(): Promise<void>
  addSession(sessionId: string, at?: SessionMapPoint): Promise<void>
  moveBox(sessionId: string, to: SessionMapPoint): Promise<void>
  takeOff(sessionId: string): Promise<void>
  toggleDispatcher(sessionId: string): Promise<void>
  guide(from: string, to: string, said: GuidelineSaid): Promise<boolean>
  unguide(from: string, to: string): Promise<void>
}

export type MapState = MapSource & MapDerived & MapUi & MapOpening & MapPicking & MapActing
