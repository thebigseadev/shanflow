// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense } from 'react'
import { useT } from '../../i18n'
import { Button } from '../controls'
import { isMacPlatform } from '../lib/keyboard'
import { PageLinks, useTerminalLink } from './BrowserLink'
import { Cmd } from './Cmd'
import { CloseButton } from './SheetFrame'
import type { PlanTerminal } from './usePlanTerminal'

const installCmd = (): string => (isMacPlatform() ? 'curl -fsSL https://claude.ai/install.sh | bash' : 'irm https://claude.ai/install.ps1 | iex')

const SheetTermViewport = lazy(() => import('../dock/terminal/TermViewport').then((m) => ({ default: m.SheetTermViewport })))
const TermGridProbe = lazy(() => import('../dock/terminal/TermViewport').then((m) => ({ default: m.TermGridProbe })))

export function PlanBody({ plan }: { plan: PlanTerminal }) {
  const { step } = plan
  const link = useTerminalLink(step.at === 'signing-in' ? step.terminalId : null)
  const t = useT()
  if (step.at === 'before') return plan.cantOpen && <OwnTerminalSteps />
  const ended = step.at === 'ended'
  return (
    <>
      {ended ? (
        <p className="si-fail">{t('settings.signIn.fail.other')}</p>
      ) : (
        <div className="si-wait">
          <span className="si-spin" aria-hidden="true" />
          <span role="status">{t('settings.signIn.waitingBrowser')}</span>
          {link && (
            <span className="si-links">
              <PageLinks link={link} />
            </span>
          )}
        </div>
      )}
      <div className="si-term">
        <Suspense fallback={null}>
          {'terminalId' in step ? <SheetTermViewport terminalId={step.terminalId} grid={step.grid} /> : <TermGridProbe onGrid={plan.run} />}
        </Suspense>
      </div>
    </>
  )
}

function OwnTerminalSteps() {
  const t = useT()
  return (
    <>
      <p className="si-fail">{t('settings.signIn.fail.other')}</p>
      <ol className="si-steps">
        <li className="si-step-cmd">
          <span>{t('settings.signIn.claude.stepInstall')}</span>
          <Cmd text={installCmd()} />
        </li>
        <li>
          <span>{t('settings.signIn.claude.stepRun')}</span>
          <Cmd text="claude" />
        </li>
        <li>
          <span>{t('settings.signIn.claude.stepSignIn')}</span>
        </li>
      </ol>
    </>
  )
}

export function PlanActions({ plan, closeLabel, close }: { plan: PlanTerminal; closeLabel: string; close: () => void }) {
  const t = useT()
  if (plan.running) {
    return (
      <div className="sheet-actions">
        <Button onClick={plan.cancel}>{t('common.cancel')}</Button>
      </div>
    )
  }
  const failed = plan.step.at !== 'before' || plan.cantOpen
  return (
    <div className="sheet-actions">
      <Button variant="primary" data-tip={failed ? undefined : t('settings.signIn.claude.signInTip')} onClick={plan.start}>
        {t(failed ? 'settings.tryAgain' : 'settings.signIn.signIn')}
      </Button>
      <CloseButton label={closeLabel} onClick={close} />
    </div>
  )
}
