// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from '../../components/lib/placement/mode'
import { trace } from '../../components/lib/trace'
import { floatedFacet, messagesDocked, messagesShown } from '../dock-visibility'
import { putFloatAway } from '../side-slot'
import type { Slice } from './kit'

const log = trace('store')

const STORAGE_KEY = 'messages-placement'

export type MessagesPlacement = Extract<PlacementMode, 'popover' | 'float' | 'dock'>

export const MESSAGES_MODES: MessagesPlacement[] = ['popover', 'float', 'dock']

const isMode = (p: unknown): p is MessagesPlacement => (MESSAGES_MODES as unknown[]).includes(p)

function readPlacement(): MessagesPlacement {
  const saved = localStorage.getItem(STORAGE_KEY)
  return isMode(saved) ? saved : 'dock'
}

export interface MessagesPanelSlice {
  messagesPlacement: MessagesPlacement
  messagesAt: Exclude<MessagesPlacement, 'dock'> | null
  messagesPeer: Record<string, string>
  toggleMessages(): void
  openMessages(): void
  closeMessages(): void
  placeMessages(p: PlacementMode): void
  showConversation(peerId: string | null): void
}

export const createMessagesPanelSlice: Slice<MessagesPanelSlice> = (set, get) => ({
  messagesPlacement: readPlacement(),
  messagesAt: null,
  messagesPeer: {},

  toggleMessages: () => {
    const s = get()
    if (messagesShown(s) || messagesDocked(s)) s.closeMessages()
    else s.openMessages()
  },
  openMessages: () => {
    const s = get()
    s.showSide()
    if (s.messagesAt || messagesDocked(get())) return
    log('messages.open', { at: s.messagesPlacement })
    if (s.messagesPlacement === 'dock') return s.revealFacet('messages')
    const floated = s.messagesPlacement === 'float' ? floatedFacet(s) : null
    if (floated) putFloatAway(s, floated)
    set({ messagesAt: s.messagesPlacement })
  },
  closeMessages: () => {
    log('messages.close')
    if (messagesDocked(get())) get().toggleDockCollapsed()
    set({ messagesAt: null })
  },
  placeMessages: (p) => {
    const s = get()
    const at = s.messagesAt ?? (messagesDocked(s) ? 'dock' : s.messagesPlacement)
    if (!isMode(p) || p === at) return
    localStorage.setItem(STORAGE_KEY, p)
    get().closeMessages()
    set({ messagesPlacement: p })
    get().openMessages()
  },
  showConversation: (peerId) => {
    const id = get().activeId!
    const { [id]: _, ...rest } = get().messagesPeer
    set({ messagesPeer: peerId ? { ...rest, [id]: peerId } : rest })
  }
})
