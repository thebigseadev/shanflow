// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import type { AsideMessageRef } from '@shared/protocol'
import { useStore } from '../../store'
import type { Aside } from '../../store/types'
import { activateProps } from '../lib/activate'
import { threadImages } from '../lib/threadImages'
import { OpenImageContext } from '../thread/prose/MdImage'
import { dayLabel, timeLabel } from '../browser/menu/when'
import { ForkGlyph, MsgGlyph } from './asideGlyphs'
import { AsideExchange } from './AsideExchange'
import { oneLine } from './asideFormat'
import { useAsideFollow } from './useAsideFollow'
import { JumpLatest } from '../thread/JumpLatest'
import { useT } from '../../i18n'

function MessageChip({ sessionId, message }: { sessionId: string; message: AsideMessageRef }) {
  const t = useT()
  const show = useStore((s) => s.showAsideMessage)
  const act = message.id ? { ...activateProps(() => show(sessionId, message), 'button'), 'data-tip': t('thread.aside.showInThread') } : {}
  return (
    <span className={message.id ? 'iref' : 'iref plain'} {...act}>
      <span className="g">
        <MsgGlyph />
      </span>
      <span className="nm">{oneLine(message.opening)}</span>
    </span>
  )
}

function Scope({ sessionId, aside }: { sessionId: string; aside: Aside }) {
  const t = useT()
  const { scope } = aside
  if (scope.kind === 'explain')
    return (
      <>
        <span className="al">{t('thread.aside.breakDown')}</span>
        <MessageChip sessionId={sessionId} message={scope.message} />
      </>
    )
  if (scope.kind === 'message') return <MessageChip sessionId={sessionId} message={scope.message} />
  return <span className="al">{t(scope.kind === 'before-first-turn' ? 'thread.aside.beforeFirst' : 'thread.aside.wholeSession')}</span>
}

function startedWhen(at: number): string {
  const now = Date.now()
  const day = dayLabel(at, now)
  return day === dayLabel(now, now) ? timeLabel(at) : `${day} ${timeLabel(at)}`
}

export function AsideStart({ sessionId, aside }: { sessionId: string; aside: Aside | undefined }) {
  const t = useT()
  return (
    <div className="a-head" data-tip={t('thread.aside.startTip')}>
      <ForkGlyph />
      {aside ? <Scope sessionId={sessionId} aside={aside} /> : <span className="al">{t('thread.aside.new')}</span>}
      <span className="rule" />
      {aside && <span className="when">{startedWhen(aside.startedAt)}</span>}
    </div>
  )
}

export function AsideConversation({ sessionId, aside }: { sessionId: string; aside: Aside | undefined }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const follow = useAsideFollow(scrollRef, aside?.id, aside?.lastAskedAt)
  const exchanges = aside?.exchanges ?? []
  return (
    <>
      <div
        className={`aside-scroll${follow.away ? ' reading' : ''}`}
        ref={scrollRef}
        onScroll={follow.onScroll}
        data-va-read
        data-va-surface="aside"
        data-va-verbs="copy quote"
      >
        <AsideStart sessionId={sessionId} aside={aside} />
        <OpenImageContext.Provider value={threadImages}>
          {aside && exchanges.map((_, i) => <AsideExchange key={i} sessionId={sessionId} aside={aside} index={i} />)}
        </OpenImageContext.Provider>
      </div>
      <div className="aside-jump">
        <JumpLatest
          key={aside?.id}
          away={follow.away}
          atEnd={follow.atEnd}
          send={aside && { n: aside.lastAskedAt, word: 'sent' }}
          following={follow.following}
          onJump={follow.toEnd}
        />
      </div>
    </>
  )
}
