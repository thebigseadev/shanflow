// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useRef, useState, type ReactNode } from 'react'
import type { StartChoice, StartProposal, StartSetup } from '@shared/protocol'
import { useClampOverflow, useFindOpens } from '../../lib/useClampOverflow'
import { withInlineCode } from './DecisionCard'
import { StartFacts, UnavailableLine } from './StartFacts'
import { StartOptions } from './StartOptions'
import { keyTip } from './approval-copy'
import { cardChoice } from './card-keys'
import { HiddenNote } from './HiddenCodes'
import { useT } from '../../../i18n'
import { Button } from '../../controls'

interface StartBodyProps {
  proposal: StartProposal
  setup: StartSetup
  onSetup: (setup: StartSetup) => void
  busy: boolean
  decline: string
  onAnswer: (choice: StartChoice) => void
  children?: ReactNode
}

export function StartBody({ proposal, setup, onSetup, busy, decline, onAnswer, children }: StartBodyProps) {
  const t = useT()
  const [opts, setOpts] = useState(false)
  const optsId = useId()
  return (
    <>
      <BriefQuote brief={proposal.brief} />
      <HiddenNote of={[proposal.title, proposal.brief]} />
      <StartFacts proposal={proposal} setup={setup} />
      <UnavailableLine proposal={proposal} />
      {opts && <StartOptions id={optsId} proposal={proposal} setup={setup} onChange={onSetup} />}
      {children}
      <div className="dc-acts">
        <Button
          variant="primary"
          disabled={busy}
          {...keyTip(1, t('thread.start.ownSession'))}
          {...cardChoice(1)}
          onClick={() => onAnswer('start')}
        >
          {t('thread.start.start')}
        </Button>
        <Button disabled={busy} {...keyTip(2, t('thread.start.hereTip'))} {...cardChoice(2)} onClick={() => onAnswer('here')}>
          {t('thread.start.doHere')}
        </Button>
        <Button aria-expanded={opts} aria-controls={optsId} onClick={() => setOpts(!opts)}>
          {t('thread.start.options')}
        </Button>
        <Button disabled={busy} {...keyTip(3, decline)} {...cardChoice(3, 'safe')} onClick={() => onAnswer('decline')}>
          {decline}
        </Button>
      </div>
    </>
  )
}

function BriefQuote({ brief }: { brief: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const overflows = useClampOverflow(ref, brief)
  useFindOpens(ref, () => setOpen(true))
  return (
    <>
      <div ref={ref} className={open ? 'dc-quote' : 'dc-quote clamped'}>
        {withInlineCode(brief)}
      </div>
      {overflows && (
        <button type="button" className="dc-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? 'common.showLess' : 'common.showMore')}
        </button>
      )}
    </>
  )
}
