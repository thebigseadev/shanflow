// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ConversationTag } from '@shared/conversation-ref'
import type { PageNotesPart, PromptFile, PromptImage, SendMention, TerminalOutputPart } from '@shared/protocol'

export interface QueuedPrompt {
  text: string
  images?: PromptImage[] | undefined
  files?: PromptFile[] | undefined
  mention?: SendMention | undefined
  doc?: ComposerDoc | undefined
  pageNotes?: PageNotesPart | undefined
  terminalOutput?: TerminalOutputPart[] | undefined
}

export interface TerminalTag {
  terminalId: string
  name: string
}

export type DocSeg =
  | { k: 'text'; text: string }
  | { k: 'hash'; name: string; id?: string | undefined; typed?: boolean | undefined }
  | { k: 'agent'; name: string }
  | { k: 'fref'; path: string; kind: 'file' | 'folder'; root?: string | undefined }
  | { k: 'ref'; id: string }
  | ({ k: 'term' } & TerminalTag)
  | ({ k: 'conv' } & ConversationTag)

export interface ComposerDoc {
  segs: DocSeg[]
  blocks: ComposerBlock[]
  images: PromptImage[]
  files: PromptFile[]
}

export interface MediaPayload {
  mediaType: string
  data: string
  bytes: number
  width?: number | undefined
  height?: number | undefined
  file?: PromptFile | undefined
  held?: HeldFile | undefined
}

export interface HeldFile {
  name: string
  mediaType: string
  data: string
  size: number
}

export interface ComposerBlock {
  id: string
  kind: 'paste' | 'quote' | 'media'
  text: string
  media?: MediaPayload | undefined
}

export interface SkillInfo {
  name: string
  scope: 'project' | 'user' | 'plugin'
  description?: string
  plugin?: string
}
