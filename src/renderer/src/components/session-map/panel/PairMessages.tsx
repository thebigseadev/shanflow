// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { SessionMapMessage } from '@shared/protocol'
import { timeLabel } from '../../browser/menu/when'
import { ByDay } from '../../messages/ByDay'
import { SentMessage } from '../../thread/gates/SentMessage'
import { nameIn } from '../map-facts'
import { useSessionMap } from '../map-store'

const LIKELY_HEIGHT = 90
const ROOM_FOR = 6

function PairMessage({ message: { fromId, fromTitle, at, text, title } }: { message: SessionMapMessage }) {
  const [open, setOpen] = useState(false)
  const name = useSessionMap((s) => nameIn(s.sessions, fromId) || fromTitle)
  return (
    <div className="smap-msg smap-prose">
      <div className="smap-msghead">
        <span className="smap-from">{name}</span>
        <time dateTime={at}>{timeLabel(Date.parse(at))}</time>
      </div>
      <SentMessage title={title} body={text} open={open} onToggle={() => setOpen(!open)} />
    </div>
  )
}

export function PairMessages({ messages, expected }: { messages: readonly SessionMapMessage[] | null; expected: number }) {
  return (
    <div className="smap-msgs">
      {messages ? (
        <ByDay items={messages} at={(m) => m.at} draw={(m) => <PairMessage key={`${m.at} ${m.fromId}`} message={m} />} />
      ) : (
        <div style={{ height: Math.min(expected, ROOM_FOR) * LIKELY_HEIGHT }} />
      )}
    </div>
  )
}
