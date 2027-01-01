// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Placement } from './tool-windows'

export type SessionMapAuthor = { kind: 'user' } | { kind: 'session'; sessionId: string; name: string }

export interface SessionMapPoint {
  x: number
  y: number
}

export interface SessionMapBox extends SessionMapPoint {
  sessionId: string
  hub?: true | undefined
}

export interface SessionMapGuideline {
  from: string
  to: string
  words: string
  description?: string | undefined
  madeAt: number
  by: SessionMapAuthor
  saidAt: number
}

export interface SessionMap {
  boxes: SessionMapBox[]
  guidelines: SessionMapGuideline[]
  dispatcher: string | null
  undoSteps: number
}

export type SessionMapCommand =
  | { op: 'place'; boxes: SessionMapBox[] }
  | { op: 'take_off'; sessionId: string }
  | { op: 'guide'; from: string; to: string; words?: string | undefined; description?: string | undefined }
  | { op: 'unguide'; from: string; to: string }
  | { op: 'mark_dispatcher'; sessionId: string | null }

export type SessionMapRefusalReason =
  | 'no_such_session'
  | 'nested'
  | 'same_session'
  | 'needs_words'
  | 'too_long'
  | 'description_too_long'
  | 'nothing_to_undo'

export type SessionMapResult = { ok: true; map: SessionMap } | { ok: false; reason: SessionMapRefusalReason }

export interface SessionMapCount {
  from: string
  to: string
  messages: number
}

export interface SessionMapCounts {
  at: number
  counts: SessionMapCount[]
}

export interface SessionMapMessage {
  fromId: string
  fromTitle: string
  at: string
  text: string
  title?: string | undefined
}

export interface SessionMapView extends SessionMapPoint {
  zoom: number
  panelWidth: number
}

export type SessionMapPlacement = Exclude<Placement, 'popover'>

export interface SessionMapOpened {
  map: SessionMap
  views: Partial<Record<SessionMapPlacement, SessionMapView>>
}

export interface SessionMapCallNote {
  by: string
  changes: number
  sessionIds: string[]
  pairs: [string, string][]
}

export type SessionMapTarget = { kind: 'pair'; a: string; b: string } | ({ kind: 'changes' } & SessionMapCallNote)

export interface SessionMapApi {
  sessionMapOpen(projectId: string): Promise<SessionMapOpened>
  sessionMapCounts(projectId: string): Promise<SessionMapCounts>
  sessionMapApply(projectId: string, commands: SessionMapCommand[]): Promise<SessionMapResult>
  sessionMapUndo(projectId: string): Promise<SessionMapResult>
  sessionMapMessages(projectId: string, a: string, b: string): Promise<SessionMapMessage[]>
  sessionMapSaveView(projectId: string, placement: SessionMapPlacement, view: SessionMapView): Promise<void>
  openSessionMapInWindow(projectId: string, target: SessionMapTarget): Promise<boolean>
}

export type SessionMapEvent = { type: 'sessionMap.changed'; projectId: string; map: SessionMap; call?: SessionMapCallNote | undefined }

export type SessionMapWindowPush =
  | { tool: 'sessionMap'; kind: 'changed'; map: SessionMap; call?: SessionMapCallNote | undefined }
  | { tool: 'sessionMap'; kind: 'open'; target: SessionMapTarget }
