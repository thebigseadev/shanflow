// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { PhoneStatus } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { usage } from '../../usage'
import { Button, Switch } from '../controls'
import { Check, ClaudeMark, CodexMark } from '../icons'
import { QrMark } from '../lib/QrMark'
import { useNow } from '../lib/useNow'
import { trace } from '../lib/trace'
import { PermRow } from './perm/PermParts'
import { InfoTip } from '../lib/InfoTip'
import { PhoneDevices } from './PhoneDevices'
import { PhoneProjects } from './PhoneProjects'

const api = window.api
const log = trace('settings')

export function PhonePanel() {
  const status = useStore((s) => s.phone)
  const hydrate = useStore((s) => s.hydratePhone)
  const shown = useStore((s) => s.settingsTab === 'phone')
  const t = useT()
  useEffect(() => {
    void hydrate()
  }, [hydrate])
  useEffect(() => {
    if (shown) usage.count('phone.settingsOpened')
  }, [shown])
  useEffect(() => cancelOnLeave, [])
  if (!status) return null
  return (
    <>
      <div className="sx-g" data-find="">
        <div className="sx-box prm-box phone-box">
          <div className="sx-head">
            <div className="sx-head-t">
              <b>
                {t('settings.phone.switchTitle')}
                <InfoTip title={t('settings.phone.switchTitle')} text={t('settings.phone.privacy')} />
              </b>
              <span className="phone-teach">{t('settings.phone.teach')}</span>
              {(status.error || status.keysReset) && (
                <span className="prm-warn phone-error">{t(status.error ? 'settings.phone.keysError' : 'settings.phone.keysReset')}</span>
              )}
            </div>
            <Switch
              on={status.enabled}
              ariaLabel={t('settings.phone.switchTitle')}
              onChange={(on) => {
                log('write', { key: 'phone', value: on })
                void api.phoneSetEnabled(on)
              }}
            />
          </div>
          {status.enabled && <PairRow status={status} />}
        </div>
      </div>
      {status.enabled && <PhoneDevices devices={status.devices} />}
      {status.enabled && <PhoneProjects status={status} />}
      <div className="sx-g" data-find="">
        <div className="sx-box prm-box">
          <div className="sx-head">
            <div className="sx-head-t">
              <b>
                {t('settings.phone.otherRoute')}
                <InfoTip title={t('settings.phone.otherRoute')} text={t('settings.phone.otherRouteSub')} end />
              </b>
            </div>
            <span className="phone-marks">
              <ClaudeMark aria-hidden="true" />
              <CodexMark aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </>
  )
}

const pair = (): void => void api.phoneStartPairing()

function cancelOnLeave(): void {
  if (useStore.getState().phone?.pairing) void api.phoneCancelPairing()
}

const clockOf = (expiresAt: number, now: number): string => {
  const left = Math.max(0, Math.ceil((expiresAt - now) / 1000))
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

function PairRow({ status }: { status: PhoneStatus }) {
  const t = useT()
  const p = status.pairing
  if (p?.state === 'open') return <QrRow url={p.url} expiresAt={p.expiresAt} offline={status.relay === 'retrying'} />
  if (p?.state === 'pending') return <ApproveRow name={p.name} verify={p.verify} expiresAt={p.expiresAt} />
  if (status.relay === 'retrying')
    return (
      <PermRow title={t('settings.phone.pair')} sub={t('settings.phone.relayDown')} warn>
        <Button variant="primary" disabled>
          {t('settings.phone.pairBtn')}
        </Button>
      </PermRow>
    )
  if (p?.state === 'paired')
    return (
      <div className="sx-head">
        <div className="sx-head-t">
          <div className="phone-ok">
            <Check className="phone-ok-mark" />
            {t('settings.phone.paired', { name: p.name })}
          </div>
        </div>
        <Button onClick={pair}>{t('settings.phone.pairAnother')}</Button>
      </div>
    )
  const [title, btn] =
    p?.state === 'expired' ? [t('settings.phone.expired'), t('settings.phone.newCode')] : [t('settings.phone.pair'), t('settings.phone.pairBtn')]
  return (
    <PermRow title={title} sub={t('settings.phone.grants')}>
      <Button variant="primary" onClick={pair}>
        {btn}
      </Button>
    </PermRow>
  )
}

function QrRow({ url, expiresAt, offline }: { url: string; expiresAt: number; offline: boolean }) {
  const t = useT()
  const now = useNow()
  const clock = clockOf(expiresAt, now)
  return (
    <div className="sx-head phone-qr">
      <div className="phone-qr-plate">
        <QrMark text={url} className="phone-qr-mark" />
      </div>
      <div className="sx-head-t">
        <b>{t('settings.phone.scan')}</b>
        <span className="phone-qr-left">{offline ? t('settings.phone.relayDown') : t('settings.phone.expiresIn', { time: clock })}</span>
      </div>
      <Button onClick={() => void api.phoneCancelPairing()}>{t('common.cancel')}</Button>
    </div>
  )
}

function ApproveRow({ name, verify, expiresAt }: { name: string; verify: string; expiresAt: number }) {
  const t = useT()
  const now = useNow()
  const [before, after] = t('settings.phone.verifyMatch', { code: '\u0000' }).split('\u0000')
  return (
    <div className="sx-head phone-ask">
      <div className="sx-head-t">
        <b>{t('settings.phone.approveAsk', { name })}</b>
        <span className="phone-teach">
          {before}
          <span className="phone-code-end">
            <span className="phone-code">{`${verify.slice(0, 3)} ${verify.slice(3)}`}</span>
            {after}
          </span>
        </span>
        <span className="phone-qr-left">{t('settings.phone.expiresIn', { time: clockOf(expiresAt, now) })}</span>
      </div>
      <span className="phone-row-btns">
        <Button variant="primary" onClick={() => void api.phoneApprovePairing()}>
          {t('settings.phone.approve')}
        </Button>
        <Button onClick={() => void api.phoneDenyPairing()}>{t('settings.phone.deny')}</Button>
      </span>
    </div>
  )
}
