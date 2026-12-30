// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth } from '@shared/protocol'
import { AGY_INSTALL_CMD } from '@shared/antigravity'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { isMacPlatform } from '../lib/keyboard'
import { SheetTermViewport, TermGridProbe } from '../dock/terminal/TermViewport'
import { AgySignOutSheet } from './AgySignOutSheet'
import { AgyVerifySheet } from './AgyVerifySheet'
import { AGY_INSTALL_URL, AGY_LOGIN_CMD, BUTTON } from '../engines/engine-copy'
import { engineReason } from '../engines/engine-words'
import { EngineCopy, useCheckAgain, useEngineRecheck } from '../newsession/EngineNotice'
import { Cmd } from './Cmd'
import { CloseButton, SheetFrame } from './SheetFrame'
import { useAgySignIn, type AgySignIn, type AgyStep } from './useAgySignIn'
import { useCloseOnReady } from './useCloseOnReady'
import { PageLinks, useTerminalLink } from './BrowserLink'
import { Button } from '../controls'

export function AntigravitySetUpSheet() {
  const target = useStore((s) => s.signIn)
  const auth = useStore((s) => s.engineAuth.antigravity)
  if (target?.engine !== 'antigravity') return null
  if (target.verify) return <AgyVerifySheet />
  if (!auth) return null
  return target.signOut ? <AgySignOutSheet auth={auth} switching={!!target.switching} /> : <GoogleSetUp auth={auth} />
}

const installCmd = (): string => (isMacPlatform() ? AGY_INSTALL_CMD.posix : AGY_INSTALL_CMD.windows)

const RUNNING: ReadonlySet<AgyStep['at']> = new Set(['starting', 'installing', 'signing-in'])

function GoogleSetUp({ auth }: { auth: EngineAuth }) {
  const closeSheet = useStore((s) => s.closeSignIn)
  const signIn = useAgySignIn()
  useEngineRecheck(true)
  useCloseOnReady(auth.state === 'ready', closeSheet)
  const inTerminal = signIn.step.at !== 'before'
  const running = RUNNING.has(signIn.step.at)
  const t = useT()
  return (
    <SheetFrame title={t(auth.state === 'missing' ? 'settings.signIn.agy.setUpTitle' : 'settings.signIn.agy.title')} wide={inTerminal} onClose={running ? () => {} : closeSheet}>
      <div className="si-body">
        <GoogleBody auth={auth} signIn={signIn} />
      </div>
      <GoogleActions auth={auth} signIn={signIn} close={closeSheet} />
    </SheetFrame>
  )
}

const canSetUp = (auth: EngineAuth): boolean => auth.state === 'missing' || auth.state === 'signed-out' || auth.state === 'rejected'

function GoogleBody({ auth, signIn }: { auth: EngineAuth; signIn: AgySignIn }) {
  const t = useT()
  if (auth.state === 'ready') return <p>{t('settings.signIn.agy.signedIn')}</p>
  if (signIn.step.at !== 'before') return <TerminalBody signIn={signIn} auth={auth} />
  if (!canSetUp(auth)) {
    const reason = engineReason(auth)
    return reason ? <EngineCopy text={reason} /> : null
  }
  const missing = auth.state === 'missing'
  const noPowerShell = signIn.noPowerShell && missing
  return (
    <>
      <p>{t('settings.signIn.agy.lead')}</p>
      {auth.ownKeySetUp && <p>{t('chrome.engine.agy.ownKey')}</p>}
      <button type="button" className="si-link si-more" aria-expanded={signIn.manual} onClick={signIn.toggleManual}>
        {signIn.manual ? t('settings.signIn.hideSteps') : t('settings.signIn.manualSteps')}
      </button>
      {signIn.manual && noPowerShell && <p className="si-fail">{t('settings.signIn.noPowerShell')}</p>}
      {signIn.manual && (
        <ol className="si-steps">
          {missing && (
            <li className="si-step-cmd">
              <span>{t('settings.signIn.agy.stepInstall')}</span>
              <Cmd text={noPowerShell ? AGY_INSTALL_CMD.commandPrompt : installCmd()} />
            </li>
          )}
          <li className="si-step-cmd">
            <span>{t('settings.signIn.claude.stepRun')}</span>
            <Cmd text={AGY_LOGIN_CMD} />
          </li>
          <li>
            <span>{t('settings.signIn.agy.stepSignIn')}</span>
          </li>
        </ol>
      )}
    </>
  )
}

function TerminalBody({ signIn, auth }: { signIn: AgySignIn; auth: EngineAuth }) {
  const { step } = signIn
  const ended = step.at === 'ended' || step.at === 'install-failed'
  const installing = step.at === 'installing' || (step.at === 'starting' && auth.state === 'missing')
  const link = useTerminalLink(step.at === 'signing-in' ? step.terminalId : null)
  const t = useT()
  return (
    <>
      {step.at === 'ended' && <p className="si-fail">{t('settings.signIn.stillSignedOut')}</p>}
      {step.at === 'ended' && auth.ownKeySetUp && <p>{t('chrome.engine.agy.ownKey')}</p>}
      {step.at === 'install-failed' && (
        <p className="si-fail">
          {t('settings.signIn.agy.installFailed')}{' '}
          <a className="si-link" href={AGY_INSTALL_URL} target="_blank" rel="noreferrer">
            {t('settings.agy.installGuide')}
          </a>
        </p>
      )}
      {!ended && (
        <div className="si-wait si-wraps">
          <span className="si-spin" aria-hidden="true" />
          <span role="status">{installing ? t('settings.signIn.agy.installing') : t('settings.signIn.agy.pasteCode')}</span>
          {link && (
            <span className="si-links">
              <PageLinks link={link} />
            </span>
          )}
        </div>
      )}
      <div className={`si-term${ended ? ' ended' : ''}`}>
        {'terminalId' in step ? <SheetTermViewport terminalId={step.terminalId} grid={step.grid} /> : <TermGridProbe onGrid={signIn.run} />}
      </div>
    </>
  )
}

function GoogleActions({ auth, signIn, close }: { auth: EngineAuth; signIn: AgySignIn; close: () => void }) {
  const checking = useStore((s) => !!s.engineChecking.antigravity)
  const checkAgain = useCheckAgain('antigravity')
  const { step } = signIn
  const t = useT()
  if (RUNNING.has(step.at)) {
    return (
      <div className="sheet-actions">
        {step.at === 'signing-in' && (
          <Button disabled={checking} onClick={checkAgain}>
            {checking ? BUTTON.checking : BUTTON.check}
          </Button>
        )}
        <Button onClick={signIn.cancel}>{t('common.cancel')}</Button>
      </div>
    )
  }
  const [label, tip] =
    step.at === 'before'
      ? auth.state === 'missing'
        ? [t('settings.signIn.claude.startSetup'), t('settings.signIn.agy.startSetupTip')]
        : [t('settings.signIn.signIn'), undefined]
      : [step.at === 'ended' ? t('settings.signIn.startAgain') : t('settings.tryAgain'), undefined]
  return (
    <div className="sheet-actions">
      {canSetUp(auth) ? (
        <Button variant="primary" data-tip={tip} onClick={signIn.start}>
          {label}
        </Button>
      ) : (
        auth.state !== 'ready' && (
          <Button variant="primary" disabled={checking} onClick={checkAgain}>
            {checking ? BUTTON.checking : BUTTON.check}
          </Button>
        )
      )}
      <CloseButton label={t('common.close')} onClick={close} />
    </div>
  )
}
