// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { useCopyFeedback } from '../lib/clipboard'
import { KeyForm } from './KeyForm'
import { PlanActions, PlanBody } from './PlanSignIn'
import { CloseButton, SheetFrame } from './SheetFrame'
import { ToPlanSheet } from './ToPlanSheet'
import { useConsoleSignIn, type ConsoleFailure, type ConsoleSignIn } from './useConsoleSignIn'
import { usePlanTerminal } from './usePlanTerminal'
import { textRecord } from '../../i18n/lazy'
import { Button } from '../controls'

type Way = 'plan' | 'key'

export function SignInSheet() {
  const target = useStore((s) => s.signIn)
  if (target?.engine !== 'claude' || target.signOut) return null
  return target.toPlan ? <ToPlanSheet /> : <Sheet tab={target.tab} />
}

function Sheet({ tab }: { tab: 'apiKey' | undefined }) {
  const [way, setWay] = useState<Way>(() => (tab === 'apiKey' ? 'key' : 'plan'))
  const flow = useConsoleSignIn()
  const plan = usePlanTerminal()
  const onConsole = flow.step.at !== 'before'
  const t = useT()
  const title = t('settings.signIn.claude.title')
  if (onConsole)
    return (
      <SheetFrame title={title} onClose={flow.cancel}>
        <div className="si-body">
          <ConsoleBody flow={flow} />
        </div>
        <ConsoleActions flow={flow} />
      </SheetFrame>
    )
  const tabs = <WaySeg way={way} setWay={setWay} />
  return (
    <SheetFrame title={title} wide={plan.step.at !== 'before'} onClose={plan.running ? () => {} : flow.cancel}>
      {way === 'key' ? (
        <KeyForm signIn={{ tabs, useConsole: flow.begin }} close={flow.cancel} />
      ) : (
        <>
          <div className="si-body">
            {plan.step.at === 'before' && tabs}
            <PlanBody plan={plan} />
          </div>
          <PlanActions plan={plan} closeLabel={t('common.close')} close={flow.cancel} />
        </>
      )}
    </SheetFrame>
  )
}

function WaySeg({ way, setWay }: { way: Way; setWay: (w: Way) => void }) {
  const t = useT()
  const tab = (w: Way, label: string) => (
    <button type="button" role="tab" aria-selected={way === w} className={way === w ? 'on' : ''} onClick={() => setWay(w)}>
      {label}
    </button>
  )
  return (
    <div className="seg" role="tablist" aria-label={t('settings.signIn.claude.with')}>
      {tab('plan', t('settings.signIn.claude.plan'))}
      {tab('key', t('settings.account.apiKey'))}
    </div>
  )
}

function ConsoleBody({ flow }: { flow: ConsoleSignIn }) {
  const { step } = flow
  const t = useT()
  if (step.at === 'before') return null
  if (step.at === 'failed') return <FailureLine failure={step.failure} />
  return (
    <>
      <p className="si-wait" role="status">
        <span className="si-spin" aria-hidden="true" />
        {t('settings.signIn.waitingBrowser')}
      </p>
      {step.link === null ? (
        <p className="si-small">
          <button type="button" className="si-link" onClick={flow.showLink}>
            {t('settings.signIn.browserDidntOpen')}
          </button>
        </p>
      ) : (
        <PasteCode flow={flow} link={step.link} badCode={step.badCode} />
      )}
    </>
  )
}

function PasteCode({ flow, link, badCode }: { flow: ConsoleSignIn; link: string; badCode: boolean }) {
  const { copied, copy } = useCopyFeedback(() => link)
  const t = useT()
  return (
    <form
      className="si-paste"
      id="si-paste"
      onSubmit={(e) => {
        e.preventDefault()
        flow.submitCode(new FormData(e.currentTarget).get('code')?.toString() ?? '')
      }}
    >
      <span>{t('settings.signIn.pasteLead')}</span>
      <span>
        <Button small onClick={copy}>
          {copied ? t('common.copied') : t('settings.signIn.copyLink')}
        </Button>
      </span>
      <input name="code" className={`si-field${badCode ? ' bad' : ''}`} aria-label={t('settings.signIn.code')} spellCheck={false} autoComplete="off" />
      {badCode && <p className="si-err">{t('settings.signIn.badCode')}</p>}
    </form>
  )
}

const FAILURE_LINE: Record<ConsoleFailure['reason'], string> = textRecord({
  other: 'settings.signIn.fail.other',
  network: 'settings.signIn.fail.network',
  exchange: 'settings.signIn.fail.exchange',
  'on-hold': 'settings.signIn.fail.onHold',
  managed: 'settings.signIn.fail.managed'
})

function FailureLine({ failure }: { failure: ConsoleFailure }) {
  const t = useT()
  return (
    <p className="si-fail" data-tip={failure.message}>
      {FAILURE_LINE[failure.reason]}
      {failure.url && (
        <>
          {' '}
          <a href={failure.url} target="_blank" rel="noreferrer">
            {t('settings.signIn.viewDetails')}
          </a>
        </>
      )}
    </p>
  )
}

function ConsoleActions({ flow }: { flow: ConsoleSignIn }) {
  const { step } = flow
  const t = useT()
  return (
    <div className="sheet-actions">
      {step.at === 'failed' && (
        <Button variant="primary" onClick={flow.begin}>
          {t('settings.tryAgain')}
        </Button>
      )}
      {step.at === 'waiting' && step.link !== null && (
        <Button variant="primary" submit form="si-paste">
          {t('settings.signIn.signIn')}
        </Button>
      )}
      <CloseButton label={t('common.cancel')} onClick={flow.cancel} />
    </div>
  )
}
