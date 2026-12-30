// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from '../../store'
import { messagesOnScreen } from '../../store/dock-visibility'
import { escYields } from '../../store/surface-ladder'
import { MESSAGES_MODES, type MessagesPlacement } from '../../store/slices/messages-panel'
import { useT } from '../../i18n'
import { IconButton } from '../controls'
import { ArrowRight } from '../icons'
import { SplitLayout, useListSplit } from '../lib/placement/ListStop'
import { useListToggle } from '../lib/placement/ListToggle'
import { PlacementShell } from '../lib/placement/PlacementShell'
import { MessageConversation } from './MessageConversation'
import { MessageList } from './MessageList'
import { MESSAGES_OPENING } from './messages-modes'
import { PeerName, usePeer } from './peer'

export function MessagesPanel({ placement }: { placement: MessagesPlacement }): React.JSX.Element {
  const activeId = useStore((s) => s.activeId)
  const t = useT()
  if (!activeId) return <div className="ov-empty">{t('chrome.details.noSession')}</div>
  return <SessionMessages key={activeId} sessionId={activeId} placement={placement} />
}

function NoMessages(): React.JSX.Element {
  const t = useT()
  return (
    <div className="pmsg-empty">
      <b>{t('chrome.messages.none')}</b>
      <span>{t('chrome.messages.noneHint')}</span>
    </div>
  )
}

function OpenSession({ peerId }: { peerId: string }): React.JSX.Element {
  const openSession = useStore((s) => s.openSession)
  return (
    <IconButton variant="ghost" small label={useT()('chrome.conv.openSession')} onClick={() => void openSession(peerId)}>
      <ArrowRight />
    </IconButton>
  )
}

function SessionMessages({ sessionId, placement }: { sessionId: string; placement: MessagesPlacement }): React.JSX.Element {
  const t = useT()
  const conversations = useStore((s) => s.conversations[sessionId])
  const peerId = useStore((s) => s.messagesPeer[sessionId] ?? null)
  const peer = usePeer(sessionId, peerId ?? '')
  const loadConversations = useStore((s) => s.loadConversations)
  const loadChatHistory = useStore((s) => s.loadChatHistory)
  const placeMessages = useStore((s) => s.placeMessages)
  const closeMessages = useStore((s) => s.closeMessages)
  const onScreen = useStore(messagesOnScreen)
  useEffect(() => {
    if (onScreen) void loadConversations(sessionId)
  }, [onScreen, sessionId, loadConversations])
  useEffect(() => {
    if (onScreen && peerId) void loadChatHistory(sessionId, peerId)
  }, [onScreen, sessionId, peerId, loadChatHistory])

  const { stop, probe } = useListSplit('messages', placement, peerId !== null, { itemKey: peerId })
  const list = <MessageList sessionId={sessionId} conversations={conversations ?? []} current={peerId} />
  const { toggle, slide, cover } = useListToggle({
    itemKey: peerId,
    beside: stop.beside,
    onColumn: stop.wide ? stop.toggle : undefined,
    list: { items: '.pmsg-row', current: '.pmsg-row.cur', width: stop.list, body: () => list }
  })
  const reading = peerId !== null && !cover

  return (
    <PlacementShell
      className="messages-panel"
      placement={placement}
      allowedModes={MESSAGES_MODES}
      onPlacement={placeMessages}
      widthTool="messages"
      floatOpening={MESSAGES_OPENING}
      draggable
      resizable
      label={t('chrome.palette.messages')}
      title={<span className="ts-name pmsg-title">{reading ? <PeerName peer={peer} /> : <span className="pmsg-name">{t('chrome.palette.messages')}</span>}</span>}
      actions={reading && peer.session && <OpenSession peerId={peerId} />}
      lead={peerId !== null && toggle}
      closeInDock
      onClose={closeMessages}
      closeTitle={t('common.close')}
      overlayAbove={() => escYields(useStore.getState(), placement)}
    >
      {conversations?.length === 0 && !peerId ? (
        <NoMessages />
      ) : (
        <SplitLayout tool="messages" stop={stop} list={list} item={peerId && <MessageConversation key={peerId} sessionId={sessionId} peerId={peerId} />} />
      )}
      {peerId !== null && !stop.beside && slide}
      {probe}
    </PlacementShell>
  )
}
