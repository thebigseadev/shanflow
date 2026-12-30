// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AsideMessageRef, AsideRecord, AsideRecordExchange, PromptImage } from '@shared/protocol'

export interface AsideEntry extends AsideRecordExchange {
  askId?: string | undefined
  askedAt?: number | undefined
  partial?: string | undefined
  spent?: number | undefined
}

export interface Aside extends Omit<AsideRecord, 'exchanges'> {
  exchanges: AsideEntry[]
}

export interface AsideQuote {
  text: string
  message?: AsideMessageRef | undefined
}

export type AsidePage =
  | { at: 'list' }
  | { at: 'aside'; id: string; quote?: AsideQuote | undefined }
  | { at: 'new'; back?: string | undefined; quote?: AsideQuote | undefined }

export interface AsideState {
  at: 'popover' | 'float' | null
  list: Aside[]
  loaded: boolean
  page: AsidePage
  draft: string
  draftImages: PromptImage[]
  deletedTokens: number
}

export interface AsideReveal {
  sessionId: string
  message: AsideMessageRef
}
