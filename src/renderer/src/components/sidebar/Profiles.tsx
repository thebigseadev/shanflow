// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine, EngineAuth, ExternalEngine } from '@shared/protocol'
import type { SignInTarget } from '../../store/slices/sign-in'
import { ENGINE_NAME, isExternalEngine } from '@shared/engines'
import { useStore } from '../../store'
import { readyEngines, tileEngines } from '../../store/engine-ready'
import { claudeKeyRefused, claudeKeySaved, claudePlanUsage } from '../../store/sign-in-state'
import { ENGINE_MARK } from '../icons'
import { engineStateWord } from '../engines/engine-words'
import { planShort } from '../engines/pay-line'
import { claudePlanShort, codexWarns, useClaudeAccount } from '../settings/EngineStatus'
import { openPlanBox } from './EngineUsageBox'
import { limitRows, planRows, resetText } from './limit-rows'
import { RailMenu, type MenuPos } from './RailMenu'
import { Facts } from '../lib/FactDot'
import { useT } from '../../i18n'

interface Profile {
  engine: AgentEngine
  email?: string | undefined
  plan?: string | undefined
  out?: string | undefined
  warn: boolean
  keyed?: boolean
}

function externalProfile(engine: ExternalEngine, auth: EngineAuth | undefined): Profile {
  const state = auth?.state ?? 'unknown'
  return {
    engine,
    email: auth?.email,
    plan: planShort(auth),
    out: state === 'ready' || state === 'unknown' ? undefined : engineStateWord(engine, state),
    warn: codexWarns(state),
  }
}

function useProfiles(): Profile[] {
  useClaudeAccount(true)
  const claude = useStore((s) => s.account.claude)
  const auths = useStore((s) => s.engineAuth)
  const engines = useStore(useShallow(tileEngines))
  const onKey = useStore(claudeKeySaved)
  const refused = useStore(claudeKeyRefused)
  const t = useT()
  const claudeLogin = onKey
    ? { plan: t('settings.account.apiKey'), keyed: true, out: refused ? t('settings.key.turnedDown') : undefined }
    : { email: claude?.email, plan: claudePlanShort(claude) }
  return engines.map((e) => (isExternalEngine(e) ? externalProfile(e, auths[e]) : { engine: e, ...claudeLogin, warn: refused }))
}

const pfClass = (p: Profile): string => `pf-c${p.out ? ' pf-out' : ''}${p.warn ? ' warn' : ''}`
const detail = (p: Profile): string | undefined => (p.out ? p.out.toLowerCase() : (p.email ?? p.plan))

function Face({ p }: { p: Profile }) {
  const Mark = ENGINE_MARK[p.engine]
  const ini = !p.out && p.email ? p.email[0]!.toUpperCase() : undefined
  return (
    <>
      {ini && <span className="ini">{ini}</span>}
      <span className={ini ? 'bd' : 'bd solo'}>
        <Mark aria-hidden="true" />
      </span>
    </>
  )
}

function useLineMeta(engine: AgentEngine): string | undefined {
  const plan = useStore(claudePlanUsage)
  const limits = useStore((s) => (isExternalEngine(engine) ? s.engineLimits[engine] : undefined))
  const now = Date.now()
  const row = (engine === 'claude' ? (plan ? planRows(plan, now) : []) : limitRows(limits, now))[0]
  return row && `${row.pct}%${row.reset === undefined ? '' : ` · ${resetText(row.reset)}`}`
}

interface PopProps {
  p: Profile
  at: MenuPos
  inside: React.RefObject<HTMLElement | null>
  onClose: () => void
}

function ProfilePop({ p, at, inside, onClose }: PopProps) {
  const openSettings = useStore((s) => s.openSettings)
  const openSignIn = useStore((s) => s.openSignIn)
  const openKeyForm = useStore((s) => s.openKeyForm)
  const usage = useLineMeta(p.engine)
  const signedIn = useStore((s) => readyEngines(s).includes(p.engine)) || (!p.out && !!p.email)
  const name = ENGINE_NAME[p.engine]
  const signOut = (switching?: true): void => {
    onClose()
    openSignIn('sidebar', { engine: p.engine, signOut: true, switching } as SignInTarget)
  }
  const sub = p.out ?? (p.email ? [name, p.plan].filter(Boolean).join(' · ') : p.plan)
  const t = useT()
  return (
    <RailMenu pos={at} up onClose={onClose} className="pf-pop" alsoInside={[inside]}>
      <div className="pp-head" role="group" aria-label={t('chrome.profile.account', { engine: name })}>
        <span className={pfClass(p)} aria-hidden="true">
          <Face p={p} />
        </span>
        <span className="t">
          <span className="who">{(!p.out && p.email) || name}</span>
          {sub && (
            <span className="sub">
              <Facts text={sub} />
            </span>
          )}
        </span>
      </div>
      {p.warn && (
        <button
          onClick={() => {
            onClose()
            if (isExternalEngine(p.engine)) openSignIn('sidebar', { engine: p.engine })
            else openKeyForm('sidebar')
          }}
        >
          {t(isExternalEngine(p.engine) ? 'chrome.profile.signIn' : 'chrome.engine.useAnotherKey')}
        </button>
      )}
      <div className="rail-div" />
      {!p.out && usage && (
        <button
          onClick={() => {
            onClose()
            openPlanBox(p.engine)
          }}
        >
          {t('chrome.profile.usage')}
          <span className="rm-cur">
            <Facts text={usage} />
          </span>
        </button>
      )}
      <button
        onClick={() => {
          onClose()
          openSettings(p.engine)
        }}
      >
        {t('chrome.profile.settings', { engine: name })}
      </button>
      {signedIn && (
        <>
          <div className="rail-div" />
          {!p.keyed && <button onClick={() => signOut(true)}>{t('chrome.profile.switchAccount')}</button>}
          <button onClick={() => signOut()}>{t('chrome.profile.signOut')}</button>
        </>
      )}
    </RailMenu>
  )
}

export function Profiles() {
  const profiles = useProfiles()
  const [open, setOpen] = useState<{ engine: AgentEngine; at: MenuPos } | null>(null)
  const row = useRef<HTMLSpanElement>(null)
  const shown = open && profiles.find((p) => p.engine === open.engine)
  const t = useT()
  return (
    <span className="profiles" ref={row}>
      {profiles.map((p) => {
        const name = ENGINE_NAME[p.engine]
        const more = detail(p)
        return (
          <button
            key={p.engine}
            className={pfClass(p)}
            aria-haspopup="dialog"
            aria-expanded={open?.engine === p.engine}
            aria-label={more ? t('chrome.profile.accountMore', { engine: name, more }) : t('chrome.profile.account', { engine: name })}
            data-tip={!p.out && p.email ? p.email : `${name}${more ? ` · ${more}` : ''}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setOpen(open?.engine === p.engine ? null : { engine: p.engine, at: { x: r.left - 4, y: r.top - 8 } })
            }}
          >
            <Face p={p} />
          </button>
        )
      })}
      {open && shown && <ProfilePop p={shown} at={open.at} inside={row} onClose={() => setOpen(null)} />}
    </span>
  )
}
