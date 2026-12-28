// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense } from 'react'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { claudeLoggedIn } from '../../store/sign-in-state'
import { Button } from '../controls'
import { isMacPlatform } from '../lib/keyboard'
import { BrowserLink, useTerminalLink } from './BrowserLink'
import { Cmd } from './Cmd'
import { CloseButton } from './SheetFrame'
import type { PlanTerminal } from './usePlanTerminal'

const INSTALL_GUIDE = 'https://code.claude.com/docs/en/setup'
const CMD_INSTALL = 'curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd'
const installCmd = (): string => (isMacPlatform() ? 'curl -fsSL https://claude.ai/install.sh | bash' : 'irm https://claude.ai/install.ps1 | iex')

const SheetTermViewport = lazy(() => import('../dock/terminal/TermViewport').then((m) => ({ default: m.SheetTermViewport })))
const TermGridProbe = lazy(() => import('../dock/terminal/TermViewport').then((m) => ({ default: m.TermGridProbe })))

function OtherWays() {
  const t = useT()
  return (
    <a href={INSTALL_GUIDE} target="_blank" rel="noreferrer" data-tip={t('settings.signIn.claude.otherWaysTip')}>
      {t('settings.signIn.claude.otherWays')}
    </a>
  )
}

export function PlanBody({ plan }: { plan: PlanTerminal }) {
  const { step } = plan
  const loggedIn = useStore(claudeLoggedIn)
  const installed = useStore((s) => s.claudeCodeInstalled)
  const link = useTerminalLink(step.at === 'signing-in' ? step.terminalId : null)
  const t = useT()
  if (step.at === 'before') return plan.manual && <ManualSteps startFailed={plan.noPowerShell} />
  const ended = step.at === 'ended' || step.at === 'install-failed'
  const installing = step.at === 'installing' || (step.at === 'starting' && !installed)
  return (
    <>
      {step.at === 'ended' && <p className="si-fail">{t(loggedIn ? 'settings.signIn.fail.other' : 'settings.signIn.stillSignedOut')}</p>}
      {step.at === 'install-failed' && (
        <p className="si-fail">
          {t('settings.signIn.claude.installFailed')} <OtherWays />
        </p>
      )}
      {!ended && (
        <p className="si-wait" role="status">
          <span className="si-spin" aria-hidden="true" />
          {installing ? t('settings.signIn.claude.installing') : t('settings.signIn.finishBelow')}
        </p>
      )}
      {link && <BrowserLink link={link} />}
      <div className={`si-term${ended ? ' ended' : ''}`}>
        <Suspense fallback={null}>
          {'terminalId' in step ? <SheetTermViewport terminalId={step.terminalId} grid={step.grid} /> : <TermGridProbe onGrid={plan.run} />}
        </Suspense>
      </div>
    </>
  )
}

function ManualSteps({ startFailed }: { startFailed: boolean }) {
  const installed = useStore((s) => s.claudeCodeInstalled)
  const noPowerShell = startFailed && !installed
  const t = useT()
  return (
    <>
      {noPowerShell && <p className="si-fail">{t('settings.signIn.noPowerShell')}</p>}
      <ol className="si-steps">
        {!installed && (
          <li className="si-step-cmd">
            <span>{t('settings.signIn.claude.stepInstall')}</span>
            <Cmd text={noPowerShell ? CMD_INSTALL : installCmd()} />
          </li>
        )}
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
  const { step } = plan
  const installed = useStore((s) => s.claudeCodeInstalled)
  const t = useT()
  if (step.at === 'starting' || step.at === 'installing' || step.at === 'signing-in') {
    return (
      <div className="sheet-actions">
        <Button onClick={plan.cancel}>{t('common.cancel')}</Button>
      </div>
    )
  }
  const [label, tip] =
    step.at === 'before'
      ? installed
        ? [t('settings.signIn.signIn'), t('settings.signIn.claude.signInTip')]
        : [t('settings.signIn.claude.startSetup'), t('settings.signIn.claude.startSetupTip')]
      : [step.at === 'ended' ? t('settings.signIn.startAgain') : t('settings.tryAgain'), undefined]
  return (
    <div className="sheet-actions">
      {step.at === 'before' && (
        <button type="button" className="si-link" aria-expanded={plan.manual} onClick={plan.toggleManual}>
          {t(plan.manual ? 'settings.signIn.hideSteps' : 'settings.signIn.manualSteps')}
        </button>
      )}
      <Button variant="primary" data-tip={tip} onClick={plan.start}>
        {label}
      </Button>
      <CloseButton label={closeLabel} onClick={close} />
    </div>
  )
}
