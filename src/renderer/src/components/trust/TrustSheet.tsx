// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { useT } from '../../i18n'
import { Button } from '../controls'
import { homeRelative } from '../settings/general/FolderBox'
import { ConfirmSheet } from '../sidebar/ConfirmSheet'
import { Codes } from '../thread/gates/HiddenCodes'
import './trust.css'

function FolderPath({ path }: { path: string }) {
  const shown = homeRelative(path, window.api.homeDir)
  const name = /[^\\/]*$/.exec(shown)![0] || shown
  return (
    <li>
      <Codes text={shown.slice(0, -name.length)} />
      <b>
        <Codes text={name} />
      </b>
    </li>
  )
}

export function TrustSheet() {
  const ask = useStore((s) => s.folderAsk)
  const t = useT()
  if (!ask) return null
  const { roots, older, answer } = ask
  const count = roots.length
  const many = count > 6
  const head = count > 1 ? t('chrome.trust.many', { count }) : t('chrome.trust.one')
  return (
    <ConfirmSheet
      key={roots.join('\n')}
      className="trust-sheet"
      label={head}
      head={head}
      body={
        <>
          <ul className={many ? 'trust-path many' : 'trust-path'} tabIndex={many ? 0 : undefined}>
            {roots.map((path) => (
              <FolderPath key={path} path={path} />
            ))}
          </ul>
          <p className="trust-say">
            <b>{t('chrome.trust.own', { count })}</b> {t('chrome.trust.agents', { count })} {t('chrome.trust.only')}
          </p>
        </>
      }
      after={
        <>
          <Button tip={t('chrome.trust.tip')} onClick={() => answer(true)}>
            {t('chrome.trust.yes')}
          </Button>
          {older && <span className="q-wait">{t('chrome.trust.once')}</span>}
        </>
      }
      onClose={() => answer(false)}
    />
  )
}
