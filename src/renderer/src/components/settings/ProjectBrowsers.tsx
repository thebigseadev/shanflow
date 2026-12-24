// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { profilesOn, usesChrome } from '@shared/browser-levels'
import type { BrowserProfile, ClaudeBrowser, Project } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { claudeKeySaved, claudeSignedOut } from '../../store/sign-in-state'
import { trace } from '../lib/trace'
import { Select, Switch } from '../controls'
import { useShownProfiles } from '../lib/profile-name'
import { SettingRow } from './controls'
import { useClaudeAccount } from './EngineStatus'
import { ExtItem } from './ext/ExtItem'
import { ExtGroup } from './ext/ExtParts'

const log = trace('settings')
const NONE: BrowserProfile[] = []

export function ProjectBrowsers({ project }: { project: Project }) {
  const status = useStore((s) => s.chromeExtension)
  const hydrate = useStore((s) => s.hydrateChromeExtension)
  const appChrome = useStore((s) => s.browserChrome)
  const claudeAi = useStore((s) => !claudeSignedOut(s) && !claudeKeySaved(s) && !!s.account.claude && !s.account.claude.auth)
  useClaudeAccount(true)
  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const on = usesChrome(project, { browserChrome: appChrome })
  const forClaude = project.claudeBrowser ?? (status?.known ? 'shanflow' : 'claude-in-chrome')
  const profiles = status?.profiles ?? NONE
  return (
    <>
      {on && claudeAi && status && <ExtensionForClaude project={project} value={forClaude} />}
      {profiles.length > 1 && <ProfileSwitches project={project} profiles={profiles} off={!on} others={claudeAi && forClaude === 'claude-in-chrome'} />}
    </>
  )
}

function ExtensionForClaude({ project, value }: { project: Project; value: ClaudeBrowser }) {
  const setPick = useStore((s) => s.setBrowserPick)
  const t = useT()
  return (
    <SettingRow label={t('settings.browser.forClaude.label')} teach={t('settings.browser.forClaude.teach')} consq={t('settings.browser.forClaude.consq')}>
      <Select
        ariaLabel={t('settings.browser.forClaude.label')}
        value={value}
        options={[
          { value: 'shanflow', label: t('settings.browser.ext.label') },
          { value: 'claude-in-chrome', label: 'Claude in Chrome' }
        ]}
        onChange={(v) => {
          log('write', { scope: 'project', key: 'claudeBrowser', value: v })
          setPick(project.id, { claudeBrowser: v as ClaudeBrowser })
        }}
      />
    </SettingRow>
  )
}

function ProfileSwitches({ project, profiles, off, others }: { project: Project; profiles: BrowserProfile[]; off: boolean; others: boolean }) {
  const setPick = useStore((s) => s.setBrowserPick)
  const setChrome = useStore((s) => s.setBrowserChrome)
  const t = useT()
  const picked = profilesOn(project, profiles)
  const shown = useShownProfiles()

  const flip = (profile: BrowserProfile, next: boolean): void => {
    log('write', { scope: 'project', key: 'browserProfiles', value: next })
    if (!next && picked.length === 1) return setChrome(project.id, false)
    const ids = profiles.filter((p) => (p === profile ? next : picked.includes(p))).map((p) => p.id)
    setPick(project.id, { browserProfiles: ids })
  }
  const foot = (): string => {
    if (off) return t('settings.browser.browsers.off')
    if (picked.length > 1) return t(others ? 'settings.browser.browsers.manyOthers' : 'settings.browser.browsers.many')
    const name = picked[0] ? shown(picked[0]).full : ''
    return t(others ? 'settings.browser.browsers.oneOthers' : 'settings.browser.browsers.one', { name })
  }

  return (
    <div className="sx-pane">
      <ExtGroup heading={<b>{t('settings.browser.browsers.label')}</b>} foot={foot()} dim={off}>
        {profiles.map((p) => {
          const up = p.connected && !off
          const { name, inline, full } = shown(p)
          return (
            <ExtItem key={p.id} name={name} inline={inline} status={up ? 'ok' : 'off'} state={up ? undefined : t('settings.browser.ext.notConnected')}>
              <Switch on={picked.includes(p)} ariaLabel={full} disabled={off} onChange={(next) => flip(p, next)} />
            </ExtItem>
          )
        })}
      </ExtGroup>
    </div>
  )
}
