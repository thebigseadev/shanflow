// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { NetworkMode, PermissionMode, Project } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { runMode } from '@shared/modes'
import { modeWord } from '@shared/session-words'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { useStore } from '../../../store'
import { trace } from '../../lib/trace'
import { Segmented } from '../../controls'
import { networkOf } from '../../composer/network-options'
import { ExtNote } from '../ext/ExtParts'
import { LinkButton } from '../ext/skill-groups'
import { PermBox, PermRow } from './PermParts'

const log = trace('settings')

const CODEX_ROWS: [PermissionMode, MessageKey, MessageKey][] = [
  ['acceptEdits', 'settings.perm.codex.you', 'settings.perm.codex.project'],
  ['auto', 'settings.perm.codex.reviewer', 'settings.perm.codex.project'],
  ['bypass', 'settings.perm.codex.noOne', 'settings.perm.codex.anything']
]

export function AppCodex() {
  const mode = runMode('codex', useStore((s) => s.permissionMode))
  const t = useT()
  return (
    <>
      <ExtNote>{richT(t, 'settings.perm.codex.note', { approval: <code>approval_policy</code>, sandbox: <code>sandbox_mode</code> })}</ExtNote>
      <div className="sx-g">
        <div className="sx-box">
          <table className="prm-table">
            <thead>
              <tr>
                <th>{t('settings.perm.codex.mode')}</th>
                <th>{t('settings.perm.codex.who')}</th>
                <th>{t('settings.perm.codex.writes')}</th>
              </tr>
            </thead>
            <tbody>
              {CODEX_ROWS.map(([value, who, writes]) => (
                <tr key={value} className={value === mode ? 'on' : undefined}>
                  <td>{modeWord(t, value, 'codex')}</td>
                  <td>{t(who)}</td>
                  <td>{t(writes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

const NETWORK: { value: NetworkMode; labelKey: MessageKey }[] = [
  { value: 'off', labelKey: 'settings.off' },
  { value: 'on', labelKey: 'settings.on' }
]

export function ProjectCodex({ project }: { project: Project }) {
  const appMode = useStore((s) => s.permissionMode)
  const setProjectSetting = useStore((s) => s.setProjectSetting)
  const openSettings = useStore((s) => s.openSettings)
  const t = useT()
  const bypass = (project.settings?.permissionMode ?? appMode) === 'bypass'
  const link = <LinkButton onClick={() => openSettings('permissions', 'codex')}>{t('settings.perm.file.appLink')}</LinkButton>
  return (
    <>
      <PermBox>
        <PermRow title={t('settings.perm.network.label')} sub={t(bypass ? 'settings.perm.network.bypass' : 'settings.perm.network.sub')}>
          <Segmented
            ariaLabel={t('settings.perm.network.label')}
            options={NETWORK.map(({ value, labelKey }) => ({ value, label: t(labelKey), disabled: bypass }))}
            value={bypass ? 'on' : networkOf(project.settings?.network)}
            onChange={(network) => {
              log('write', { scope: 'project', key: 'network', value: network })
              setProjectSetting(project.id, { network })
            }}
          />
        </PermRow>
      </PermBox>
      <ExtNote>{richT(t, 'settings.perm.codex.projectNote', { link })}</ExtNote>
    </>
  )
}

export function AgyNote() {
  const t = useT()
  return <ExtNote>{t('settings.perm.agy')}</ExtNote>
}
