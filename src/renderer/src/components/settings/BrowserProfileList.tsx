// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { BrowserProfile, ChromeExtensionStatus } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { Button } from '../controls'
import { onEscape } from '../lib/overlay/escape'
import { useShownProfiles, type ShownProfile } from '../lib/profile-name'
import { storesToAdd } from '../lib/stores-to-add'
import { ExtensionStoreButtons } from '../browser/ExtensionStoreButtons'
import { RenameInput } from '../sidebar/RenameInput'
import { InfoDot } from './controls'
import { ExtGroup } from './ext/ExtParts'
import { ExtItem, type ExtItemProps, type ExtMenuEntry } from './ext/ExtItem'
import { reopenLine } from './reopen-line'

const api = window.api

type Editing = { draft: string; tries: number }

export function BrowserProfileList({ status }: { status: ChromeExtensionStatus }) {
  const t = useT()
  const add = storesToAdd(status)
  const shown = useShownProfiles()
  return (
    <div className="sx-pane">
      <ExtGroup
        right={add.length > 0 && <ExtensionStoreButtons only={add} />}
        heading={
          <>
            <b>{t('settings.browser.ext.label')}</b>
            <InfoDot teach={t('settings.browser.ext.teachProfiles')} />
          </>
        }
      >
        {status.profiles.map((p) => (
          <ProfileItem key={p.id} profile={p} shown={shown(p)} />
        ))}
        {status.turnedAway.map((browser) => (
          <ExtItem
            key={browser}
            name={browser ? t('settings.browser.ext.another', { browser }) : t('settings.browser.ext.anotherAny')}
            status="off"
            detail={reopenLine(t, browser)}
            state={t('settings.browser.ext.notConnected')}
          />
        ))}
      </ExtGroup>
    </div>
  )
}

function ProfileItem({ profile, shown }: { profile: BrowserProfile; shown: ShownProfile }) {
  const t = useT()
  const [editing, setEditing] = useState<Editing | null>(null)
  const forget = useStore((s) => s.forgetBrowserProfile)
  const [forgetting, setForgetting] = useState(false)
  const { name, inline } = shown
  const taken = !!editing?.tries
  const asking = forgetting && !profile.connected

  const save = async (draft: string): Promise<void> => {
    if (draft === (taken ? editing!.draft : name)) return setEditing(null)
    const saved = await api.chromeExtensionRename(profile.id, draft)
    setEditing(saved ? null : { draft, tries: (editing?.tries ?? 0) + 1 })
  }
  const menu: ExtMenuEntry[] = [
    { label: t('settings.browser.ext.rename'), run: () => setEditing({ draft: name, tries: 0 }) },
    {
      label: t('settings.browser.ext.forget'),
      run: () => setForgetting(true),
      danger: true,
      blocked: profile.connected ? t('settings.browser.ext.forgetHeld') : undefined
    }
  ]
  const under: Pick<ExtItemProps, 'detail' | 'detailTone'> = taken
    ? { detail: t('settings.browser.ext.taken'), detailTone: 'err' }
    : asking
      ? { detail: t('settings.browser.ext.forgetAsk') }
      : { detail: profile.outdated && reopenLine(t, profile.browser) }

  return (
    <ExtItem
      name={name}
      naming={
        editing && (
          <RenameInput
            key={editing.tries}
            value={editing.draft}
            label={t('settings.browser.ext.name')}
            invalid={taken}
            onCommit={(draft) => void save(draft)}
            onCancel={() => setEditing(null)}
          />
        )
      }
      status={profile.connected ? 'ok' : 'off'}
      inline={inline}
      {...under}
      state={asking ? undefined : t(profile.connected ? 'settings.browser.ext.connected' : 'settings.browser.ext.notConnected')}
      menu={profile.needsUpdate || asking ? undefined : menu}
    >
      {asking && (
        <Button
          small
          variant="danger"
          autoFocus
          onBlur={() => setForgetting(false)}
          onKeyDown={onEscape(() => setForgetting(false))}
          onClick={() => forget(profile.id)}
        >
          {t('settings.browser.ext.forget')}
        </Button>
      )}
    </ExtItem>
  )
}
