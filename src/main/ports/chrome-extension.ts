// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChromeExtensionStatus, ExtensionAskOutcome, ExtensionStore } from '@shared/protocol'

export type ChromeTabEvent =
  | { kind: 'cdp'; tabId: number; method: string; params: unknown }
  | { kind: 'detached'; tabId: number }

export interface ChromeExtension {
  status(): ChromeExtensionStatus
  storePage(store: ExtensionStore): string | undefined
  storeApp(store: ExtensionStore): string | undefined
  known(): boolean
  onStatus(cb: (status: ChromeExtensionStatus) => void): () => void
  link(profileId: string): ProfileLink
  rename(profileId: string, name: string): boolean
  forget(profileId: string): void
  ownNames(): Promise<Record<string, string>>
  picked(profileId: string): void
}

export interface ProfileLink {
  request<T>(method: string, params: object, signal?: AbortSignal): Promise<T>
  onTabEvent(cb: (event: ChromeTabEvent) => void): () => void
  onDropped(cb: () => void): () => void
}

export type ExtensionAskReply = ExtensionAskOutcome | 'in-app-already'
