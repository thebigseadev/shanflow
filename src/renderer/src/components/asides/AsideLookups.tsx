// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINE_NAME } from '@shared/engines'
import { sessionEngineOf } from '../../store/context-window'
import type { AsideLookup, AsideLookupAnswer } from '@shared/protocol'
import { useStore } from '../../store'
import type { AsideEntry } from '../../store/types'
import { openLinkInApp } from '../browser/openLink'
import { Band } from '../thread/turn/Band'
import { DcHead, DecisionCard } from '../thread/gates/DecisionCard'
import { SiteWell } from '../thread/gates/approval-bodies'
import { Codes, HiddenNote } from '../thread/gates/HiddenCodes'
import { siteParts } from '../thread/gates/site-copy'
import { AllowSplit } from '../thread/gates/AllowSplit'
import { fmtDuration } from '../lib/format'
import { ENTER, ESC, ownKeyTip } from '../lib/keyHint'
import { useNow } from '../lib/useNow'
import { LookupGlyph } from './asideGlyphs'
import { fmtAsideCost, liveVerb, trailOf } from './asideFormat'
import { useT } from '../../i18n'
import { Button } from '../controls'

function TrailItem({ lookup }: { lookup: AsideLookup }) {
  const t = useT()
  const openFile = useStore((s) => s.openFile)
  const body = (
    <>
      <LookupGlyph kind={lookup.kind} />
      {lookup.label}
    </>
  )
  if (lookup.state === 'declined')
    return (
      <span className="lk no" data-tip={t('thread.aside.notAllowed')}>
        {body}
      </span>
    )
  if (lookup.kind === 'search')
    return (
      <span className="lk" data-tip={lookup.target}>
        {body}
      </span>
    )
  const open = lookup.kind === 'file' ? () => openFile(lookup.target) : () => openLinkInApp(lookup.target)
  return (
    <button type="button" className="lk" data-tip={lookup.target} onClick={open}>
      {body}
    </button>
  )
}

export function AsideTrail({ lookups }: { lookups: AsideLookup[] }) {
  const t = useT()
  const shown = trailOf(lookups)
  if (!shown.length) return null
  return (
    <div className="a-trail">
      {t('thread.aside.lookedUp')}
      {shown.map((l) => (
        <TrailItem key={`${l.kind}${l.label}${l.state}`} lookup={l} />
      ))}
    </div>
  )
}

export function AsideWebCard({ sessionId, lookup }: { sessionId: string; lookup: AsideLookup }) {
  const t = useT()
  const engine = useStore((s) => ENGINE_NAME[sessionEngineOf(s, sessionId)])
  const answer = useStore((s) => s.answerAsideLookup)
  const pick = (a: AsideLookupAnswer) => () => answer(sessionId, lookup.id, a)
  if (lookup.kind === 'search')
    return (
      <DecisionCard className="aside-card">
        <DcHead kind="search">{t('thread.aside.searchTitle')}</DcHead>
        <div className="dc-well">
          <Codes text={lookup.target} />
        </div>
        <HiddenNote of={lookup.target} />
        <div className="dc-acts">
          <Button
            variant="primary"
            data-tip={t('thread.aside.thisChatOnly')}
            {...ownKeyTip(ENTER)}
            onClick={pick('session')}
          >
            {t('common.allow')}
          </Button>
          <Button data-tip={t('thread.aside.answerWithout')} {...ownKeyTip(ESC)} onClick={pick('deny')}>
            {t('thread.aside.dontAllow')}
          </Button>
        </div>
      </DecisionCard>
    )
  const noun = t('thread.allow.noun.site')
  const line = (lead: string) => ({ lead, tail: '' })
  const items = [
    { key: 'once', label: t('thread.approval.allowOnce'), line: line(t('thread.allow.once.page')), pick: pick('once') },
    { key: 'turn', label: t('thread.allow.label.turn'), line: line(t('thread.allow.line.turn', { noun })), pick: pick('turn') }
  ]
  const primary = {
    key: 'session',
    label: t('thread.allow.label.session'),
    line: line(t('thread.allow.line.session', { noun, span: t('thread.aside.thisSideChat') })),
    pick: pick('session')
  }
  return (
    <DecisionCard className="aside-card">
      <DcHead kind="shield">{t('thread.approval.title.useWebsite', { engine })}</DcHead>
      <SiteWell url={lookup.target} />
      <HiddenNote of={siteParts(lookup.target)} />
      <div className="dc-acts">
        <AllowSplit primary={primary} items={items} primaryAttrs={ownKeyTip(ENTER)} />
        <Button data-tip={t('common.deny')} {...ownKeyTip(ESC)} onClick={pick('deny')}>
          {t('common.deny')}
        </Button>
      </div>
    </DecisionCard>
  )
}

export function AsideStatus({ entry }: { entry: AsideEntry }) {
  const t = useT()
  const card = entry.lookups.find((l) => l.state === 'asking')
  const now = useNow(!card)
  const secs = fmtDuration(Math.max(0, Math.floor((now - entry.askedAt!) / 1000)))
  const meta = entry.spent ? `${t('thread.thinking.tokens', { count: entry.spent, tokens: fmtAsideCost(entry.spent) })} · ${secs}` : secs
  if (card) {
    const why = t('thread.band.why.permissionFor', { command: card.kind === 'search' ? t('thread.aside.webSearch') : card.label })
    return <Band state="awaiting" word={null} meta={meta} held={{ what: t('thread.band.waitingOnYou'), why }} />
  }
  const verb = liveVerb(entry.lookups)
  return <Band state="working" word={verb && <span className="crest">{verb}</span>} meta={meta} />
}
