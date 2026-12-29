// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import type { Aside, AsideEntry } from '../../store/types'
import { MarkdownText } from '../thread'
import { BoardRefs } from '../thread/board/BoardRefs'
import { IconCopyButton } from '../thread/prose/CopyButton'
import { InlineImage } from '../thread/prose/InlineImage'
import { MagnifyGlyph } from './asideGlyphs'
import { AsideStatus, AsideTrail, AsideWebCard } from './AsideLookups'
import { fmtAsideCost, labelHeads, partialAnswer, splitNeeds } from './asideFormat'
import { Facts } from '../lib/FactDot'
import { useT } from '../../i18n'

function AnswerText({ text, digest, streaming, revealKey }: { text: string; digest: boolean; streaming: boolean; revealKey: string }) {
  if (!digest) return <MarkdownText text={text} streaming={streaming} revealKey={revealKey} />
  const [before, needs, after] = splitNeeds(text)
  if (!needs) return <MarkdownText text={labelHeads(text)} streaming={streaming} revealKey={revealKey} />
  return (
    <>
      {before.trim() && <MarkdownText text={labelHeads(before)} />}
      <div className="needs">
        <MarkdownText text={labelHeads(needs, false)} />
      </div>
      {after.trim() && <MarkdownText text={labelHeads(after, false)} streaming={streaming} />}
    </>
  )
}

function Answer({ sessionId, id, entry, digest }: { sessionId: string; id: string; entry: AsideEntry; digest: boolean }) {
  const live = !!entry.askId
  const busy = entry.lookups.some((l) => l.state === 'asking' || l.state === 'reading')
  const text = live ? (busy ? '' : partialAnswer(entry.partial)) : entry.answer
  if (!text) return null
  return (
    <div className="assist aside-a" aria-busy={live || undefined}>
      <div className="content">
        <BoardRefs sessionId={sessionId}>
          <AnswerText text={text} digest={digest} streaming={live} revealKey={id} />
        </BoardRefs>
      </div>
    </div>
  )
}

function AnswerFoot({ sessionId, asideId, entry }: { sessionId: string; asideId: string; entry: AsideEntry }) {
  const t = useT()
  const openMagnify = useStore((s) => s.openMagnify)
  const said = [
    entry.stopped && t('thread.notice.stopped'),
    entry.tokens && t('thread.thinking.tokens', { count: entry.tokens, tokens: fmtAsideCost(entry.tokens) })
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="a-foot">
      {said && (
        <span className="said">
          <Facts text={said} />
        </span>
      )}
      {entry.answer && (
        <span className="tail-acts">
          <IconCopyButton className="tail-act" label={t('thread.question.copyAnswer')} tip={t('thread.question.copyAnswer')} getText={() => entry.answer!} markdown />
        </span>
      )}
      {entry.answer && (
        <button
          className="magnify"
          aria-label={t('thread.aside.expandAnswer')}
          data-tip={t('thread.mermaid.expand')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => openMagnify({ sessionId, who: 'aside', text: entry.answer!, id: asideId })}
        >
          <MagnifyGlyph />
        </button>
      )}
    </div>
  )
}

function InFlight({ sessionId, entry }: { sessionId: string; entry: AsideEntry }) {
  const card = entry.lookups.find((l) => l.state === 'asking')
  return card ? <AsideWebCard sessionId={sessionId} lookup={card} /> : null
}

function Settled({ sessionId, aside, entry, last }: { sessionId: string; aside: Aside; entry: AsideEntry; last: boolean }) {
  const t = useT()
  const retry = useStore((s) => s.retryAside)
  if (entry.failed)
    return (
      <div className="aside-err">
        {entry.reason === 'refused'
          ? t('thread.aside.refused', { tools: entry.refused?.join(', ') ?? '' })
          : entry.reason && entry.reason !== 'no-answer'
            ? t(`thread.aside.${entry.reason}`)
            : t('thread.aside.couldntAnswer')}
        {last && (
          <button type="button" className="retry" onClick={() => retry(sessionId, aside.id)}>
            {t('thread.computer.button.tryAgain')}
          </button>
        )}
      </div>
    )
  return <AnswerFoot sessionId={sessionId} asideId={aside.id} entry={entry} />
}

function Question({ entry }: { entry: AsideEntry }) {
  const label = useT()('thread.user.copyPrompt')
  return (
    <div className="aside-ask">
      <div className="aside-q">
        {entry.quote && (
          <span className="quote">
            <span className="q-text">{entry.quote}</span>
          </span>
        )}
        {entry.question}
      </div>
      <div className="prompt-acts">
        <span className="ta-group">
          <IconCopyButton className="ta-btn" label={label} tip={label} getText={() => entry.question || entry.quote!} />
        </span>
      </div>
    </div>
  )
}

export function AsideExchange({ sessionId, aside, index }: { sessionId: string; aside: Aside; index: number }) {
  const entry = aside.exchanges[index]!
  const digest = aside.scope.kind === 'explain'
  return (
    <>
      {!!entry.images?.length && (
        <div className="pc-imgs aside-imgs">
          {entry.images.map((im, i) => (
            <InlineImage key={i} src={`data:${im.mediaType};base64,${im.data}`} />
          ))}
        </div>
      )}
      {!(digest && index === 0) && (entry.question || entry.quote) && <Question entry={entry} />}
      <AsideTrail lookups={entry.lookups} />
      {entry.askId && <InFlight sessionId={sessionId} entry={entry} />}
      <Answer sessionId={sessionId} id={`${aside.id}:${index}`} entry={entry} digest={digest} />
      {entry.askId ? (
        <AsideStatus entry={entry} />
      ) : (
        <Settled sessionId={sessionId} aside={aside} entry={entry} last={index === aside.exchanges.length - 1} />
      )}
    </>
  )
}
