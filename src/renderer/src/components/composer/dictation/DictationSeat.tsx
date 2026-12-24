// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DictationModel } from '@shared/protocol'
import { useT, type T } from '../../../i18n'
import { Button } from '../../controls'
import { Mic, MicOff } from '../../icons'
import { keyTip } from '../../lib/chords'
import type { DictationVM } from './useDictation'
import { megabytes, modelSize } from './model-size'
import { tipOnceMoved } from './tip-once-moved'

const RING = 2 * Math.PI * 8.5
const isWin = (): boolean => window.api.platform === 'win32'

function Card({ title, body, small, actions }: { title: string; body: string; small?: string; actions: React.ReactNode }) {
  return (
    <div className="dict-card" role="dialog" aria-label={title}>
      <h4>{title}</h4>
      <p>{body}</p>
      {small && <p className="sm">{small}</p>}
      <div className="acts">{actions}</div>
    </div>
  )
}

function DictCards({ d, t }: { d: DictationVM; t: T }) {
  const size = d.model && 'bytes' in d.model ? modelSize(d.model.bytes) : ''
  const close = <Button onClick={d.closeCard}>{t('composer.dictation.close')}</Button>
  if (d.card === 'consent')
    return (
      <Card
        title={t('composer.dictation.consent.title')}
        body={t('composer.dictation.consent.body')}
        small={t('composer.dictation.consent.model', { size })}
        actions={
          <>
            <Button onClick={d.closeCard}>{t('composer.dictation.later')}</Button>
            <Button variant="primary" onClick={d.turnOn}>{t('composer.dictation.turnOn')}</Button>
          </>
        }
      />
    )
  if (d.card === 'denied')
    return (
      <Card
        title={t('composer.dictation.denied.title')}
        body={t(isWin() ? 'composer.dictation.denied.win' : 'composer.dictation.denied.mac')}
        actions={
          <>
            {close}
            <Button variant="primary" onClick={d.openSettings}>
              {t(isWin() ? 'composer.dictation.denied.openWin' : 'composer.dictation.denied.openMac')}
            </Button>
          </>
        }
      />
    )
  if (d.card === 'dlfail')
    return (
      <Card
        title={t('composer.dictation.dlfail.title')}
        body={t('composer.dictation.dlfail.body')}
        actions={
          <>
            {close}
            <Button variant="primary" onClick={d.retry}>{t('composer.dictation.retry')}</Button>
          </>
        }
      />
    )
  if (d.card === 'cantrun')
    return <Card title={t('composer.dictation.cantrun.title')} body={t(isWin() ? 'composer.dictation.cantrun.win' : 'composer.dictation.cantrun.mac')} actions={close} />
  return null
}

function wait({ received, bytes }: Extract<DictationModel, { state: 'downloading' }>, t: T): { text: string; tip: string } {
  if (received === bytes) return { text: t('composer.dictation.getting'), tip: t('composer.dictation.gettingTip') }
  const progress = t('composer.dictation.progress', { done: megabytes(received), size: modelSize(bytes) })
  return { text: progress, tip: t('composer.dictation.downloading', { progress }) }
}

function Ring({ model }: { model: DictationModel }) {
  const share = model.state === 'downloading' ? model.received / model.bytes : 0
  return (
    <svg className="dict-ring" viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r="8.5" className="track" />
      <circle cx="10" cy="10" r="8.5" className="arc" strokeDasharray={RING} strokeDashoffset={RING * (1 - share)} transform="rotate(-90 10 10)" />
    </svg>
  )
}

export function DictationSeat({ d }: { d: DictationVM }) {
  const t = useT()
  const downloading = d.model?.state === 'downloading' ? d.model : null
  const waiting = downloading && wait(downloading, t)
  const blocked = d.card === 'denied' || d.card === 'cantrun'
  return (
    <span className="dict-seat">
      <DictCards d={d} t={t} />
      {waiting ? (
        <>
          <span className="dict-note" role="progressbar" aria-label={waiting.tip} data-tip={waiting.tip}>
            {waiting.text}
          </span>
          <button type="button" className="dict-cancel" onClick={d.cancelDownload}>
            {t('composer.dictation.cancel')}
          </button>
        </>
      ) : (
        d.note && <span className="dict-note">{t(`composer.dictation.note.${d.note}`)}</span>
      )}
      <button
        type="button"
        className={`dict-mic${downloading ? ' loading' : ''}`}
        aria-label={t('composer.dictation.mic')}
        {...(waiting ? { 'data-tip': waiting.tip } : { 'data-tip': t('composer.dictation.mic'), ...keyTip('dictate') })}
        {...tipOnceMoved}
        onClick={d.toggle}
      >
        {blocked ? <MicOff /> : <Mic />}
        {downloading && <Ring model={downloading} />}
      </button>
    </span>
  )
}
