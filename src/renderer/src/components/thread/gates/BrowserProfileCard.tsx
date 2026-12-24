// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, type ReactNode } from 'react'
import { profilesOn } from '@shared/browser-levels'
import type { BrowserProfile, ExtensionAskAbout } from '@shared/protocol'
import { useStore } from '../../../store'
import { useT } from '../../../i18n'
import { Button } from '../../controls'
import { useShownProfiles } from '../../lib/profile-name'
import { keyTip } from './approval-copy'
import { cardChoice, cardKeys } from './card-keys'
import { DcHead, DecisionCard } from './DecisionCard'
import { UnattendedLine } from './UnattendedLine'

const NONE: BrowserProfile[] = []

export function BrowserProfileCard({ sessionId, requestId, about }: { sessionId: string; requestId: string; about: ExtensionAskAbout }) {
  const t = useT()
  const known = useStore((s) => s.chromeExtension?.profiles ?? NONE)
  const projectId = useStore((s) => s.sessions.find((x) => x.id === sessionId)?.projectId)
  const project = useStore((s) => s.projects.find((p) => p.id === projectId))
  const hydrate = useStore((s) => s.hydrateChromeExtension)
  const press = useStore((s) => s.pressExtensionAsk)
  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const on = profilesOn(project, known)
  const use = (profile: BrowserProfile): void => press(sessionId, { profile: profile.id })
  const inApp = (primary: boolean): ReactNode => (
    <Button
      {...(primary && { variant: 'primary' as const })}
      tip={t('thread.extAsk.inAppTip')}
      {...cardChoice(primary ? 1 : undefined, 'safe')}
      onClick={() => press(sessionId, 'in-app')}
    >
      {t('thread.extAsk.inApp')}
    </Button>
  )
  const body =
    about === 'pick' ? (
      <PickBody profiles={lastPickedFirst(on)} onPick={use} inApp={inApp(false)} requestId={requestId} />
    ) : (
      <MissingBody missing={known.find((p) => p.id === about.missing)} on={on} onPick={use} inApp={inApp(true)} requestId={requestId} />
    )
  return (
    <div className="q-seat">
      <DecisionCard className="ext-ask" {...cardKeys()}>
        {body}
      </DecisionCard>
    </div>
  )
}

interface BodyProps {
  onPick: (profile: BrowserProfile) => void
  inApp: ReactNode
  requestId: string
}

function PickBody({ profiles, onPick, inApp, requestId }: BodyProps & { profiles: BrowserProfile[] }) {
  const t = useT()
  const shown = useShownProfiles()
  return (
    <>
      <DcHead kind="globe">{t('thread.extAsk.which')}</DcHead>
      <div className="dc-list">
        {profiles.map((p, i) => {
          const { name, inline, full } = shown(p)
          return (
            <button key={p.id} className="dc-cand" {...keyTip(i + 1, t('thread.extAsk.use', { name: full }))} {...cardChoice(i + 1)} onClick={() => onPick(p)}>
              <span className="n">{i + 1}</span>
              <span className="nm">{name}</span>
              {inline && <span className="pj">{inline}</span>}
              {!p.connected && <span className="when">{t('settings.browser.ext.notConnected')}</span>}
            </button>
          )
        })}
      </div>
      {profiles.some((p) => shown(p).numbered) && <div className="dc-note">{t('thread.extAsk.tellApart')}</div>}
      <UnattendedLine requestId={requestId} safe={t('thread.extAsk.inApp')} />
      <div className="dc-acts">{inApp}</div>
    </>
  )
}

function MissingBody({ missing, on, onPick, inApp, requestId }: BodyProps & { missing: BrowserProfile | undefined; on: readonly BrowserProfile[] }) {
  const t = useT()
  const shown = useShownProfiles()
  if (!missing) return null
  const others = on.filter((p) => p.connected && p.id !== missing.id)
  return (
    <>
      <DcHead kind="globe">{t('thread.extAsk.missing', { name: shown(missing).full })}</DcHead>
      <div className="dc-note">{t(on.length > 1 ? 'thread.extAsk.missingNote' : 'thread.extAsk.missingOnly')}</div>
      <UnattendedLine requestId={requestId} safe={t('thread.extAsk.inApp')} />
      <div className="dc-acts">
        {inApp}
        {others.map((p, i) => (
          <Button key={p.id} {...cardChoice(i + 2)} onClick={() => onPick(p)}>
            {t('thread.extAsk.use', { name: shown(p).full })}
          </Button>
        ))}
      </div>
    </>
  )
}

function lastPickedFirst(profiles: readonly BrowserProfile[]): BrowserProfile[] {
  const last = Math.max(0, ...profiles.map((p) => p.pickedAt ?? 0))
  const top = last ? profiles.filter((p) => p.pickedAt === last) : []
  return [...top, ...profiles.filter((p) => !top.includes(p))]
}
