// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { pairKey, type MapPair, type MapPairKind } from '@shared/session-map/map-pairs'
import { useT } from '../../../i18n'
import { nameIn } from '../map-facts'
import { useSessionMap } from '../map-store'
import { GuidelineBlock, UnsaidWay } from './GuidelineBlock'
import { KindMark } from './KindMark'
import { PairMessages } from './PairMessages'
import { PanelHead } from './PanelHead'
import { usePairMessages } from './usePairMessages'

type LineFacts = Pick<MapPair, 'kind' | 'messages'>
type Ends = { a: string; b: string }

const NOT_COUNTED: LineFacts = { kind: 'plain', messages: null }

function Wanted({ a, b, kind }: Ends & { kind: MapPairKind }) {
  const t = useT()
  const guidelines = useSessionMap((s) => s.shown.guidelines)
  const dispatcher = useSessionMap((s) => (s.shown.dispatcher ? nameIn(s.sessions, s.shown.dispatcher) : ''))
  const ways = [
    { from: a, to: b },
    { from: b, to: a }
  ].map((way) => ({ ...way, guideline: guidelines.find((g) => g.from === way.from && g.to === way.to) }))
  return (
    <>
      {kind === 'covered' && <p className="smap-advice">{t('session-map.panel.adviceDispatcher', { name: dispatcher })}</p>}
      {ways.map(({ from, guideline }) => guideline && <GuidelineBlock key={from} guideline={guideline} />)}
      {ways.map(({ from, to, guideline }) => !guideline && <UnsaidWay key={from} from={from} to={to} />)}
    </>
  )
}

function Traffic({ a, b, children }: Ends & { children: ReactNode }) {
  const t = useT()
  const totals = useSessionMap((s) => s.totals)
  const sessions = useSessionMap((s) => s.sessions)
  const [there, back] = [totals?.sent(a, b) ?? 0, totals?.sent(b, a) ?? 0]
  const shown = (sent: number): string => (totals ? t.number(sent) : t('session-map.count.pending'))
  return (
    <div className="smap-talk">
      <div className="smap-talkhead">
        <h3>{t('session-map.panel.messages')}</h3>
        <span>{t('session-map.head.period')}</span>
      </div>
      <div className="smap-share" aria-hidden="true">
        {there > 0 && <i style={{ flexGrow: there }} />}
        {back > 0 && <i className="back" style={{ flexGrow: back }} />}
      </div>
      <div className="smap-ends">
        <span>
          {nameIn(sessions, a)} <b>{shown(there)}</b>
        </span>
        <span>
          <b>{shown(back)}</b> {nameIn(sessions, b)}
        </span>
      </div>
      {children}
    </div>
  )
}

function NoTraffic({ kind }: { kind: MapPairKind }) {
  const t = useT()
  return (
    <div className="smap-talk">
      <h3>{t('session-map.panel.noMessages')}</h3>
      <p className="smap-advice">{t(kind === 'new' ? 'session-map.panel.newWait' : 'session-map.panel.quiet')}</p>
    </div>
  )
}

export function LineDetail({ a, b }: Ends) {
  const t = useT()
  const { kind, messages } = useSessionMap((s) => s.pairs.find((p) => p.id === pairKey(a, b))) ?? NOT_COUNTED
  const read = usePairMessages(a, b, messages !== 0)
  return (
    <>
      <PanelHead>
        <KindMark kind={kind} />
        {t(`session-map.kind.${kind}`)}
      </PanelHead>
      <div className="smap-detail" onScroll={read.onScroll}>
        <Wanted a={a} b={b} kind={kind} />
        {messages === 0 ? (
          <NoTraffic kind={kind} />
        ) : (
          <Traffic a={a} b={b}>
            <PairMessages messages={read.messages} expected={messages ?? 1} />
          </Traffic>
        )}
      </div>
    </>
  )
}
