// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { ExtensionBrowser } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { SettingRow } from './controls'
import { Button } from '../controls'
import { StateDot } from '../lib/FactDot'
import { storesToAdd } from '../lib/stores-to-add'
import { ExtensionStoreButtons } from '../browser/ExtensionStoreButtons'
import { BrowserProfileList } from './BrowserProfileList'
import { reopenLine } from './reopen-line'

const api = window.api

export function ChromeExtensionRow() {
  const status = useStore((s) => s.chromeExtension)
  const stores = useStore((s) => !!s.chromeExtension?.stores)
  const hydrate = useStore((s) => s.hydrateChromeExtension)
  const t = useT()
  const live: (ExtensionBrowser | undefined)[] = status?.connected ? [status.browser] : []
  const connected = live.length > 0

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  if (status && status.profiles.length + status.turnedAway.length > 1) return <BrowserProfileList status={status} />
  const teach = t('settings.browser.ext.teachProfiles')

  return (
    <SettingRow
      label={t('settings.browser.ext.label')}
      teach={stores ? teach : `${t('settings.browser.ext.teach')} ${teach}`}
      consq={
        connected ? (
          <>
            {live.map((browser, i) => (
              <span key={browser ?? i} className="ext-live" {...(browser && { 'data-tip': t('settings.browser.ext.connectedTip', { browser }) })}>
                <StateDot ok />
                {browser ? t('settings.browser.ext.connectedIn', { browser }) : t('settings.browser.ext.connected')}
              </span>
            ))}
            {status?.profiles[0]?.outdated && <span className="ext-live">{reopenLine(t, status.browser)}</span>}
          </>
        ) : (
          <>
            <StateDot ok={false} />
            {t('settings.browser.ext.notConnected')}
          </>
        )
      }
    >
      {status?.connected ? (
        <ExtensionStoreButtons only={storesToAdd(status)} />
      ) : stores ? (
        <ExtensionStoreButtons />
      ) : (
        <Button onClick={() => void api.chromeExtensionShowFolder()}>{t('settings.browser.ext.showFolder')}</Button>
      )}
    </SettingRow>
  )
}
