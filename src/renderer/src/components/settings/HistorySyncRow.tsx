// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from '../../store'
import { useT } from '../../i18n'
import { trace } from '../lib/trace'
import { SettingRow } from './controls'
import { Button, Switch } from '../controls'

const log = trace('settings')

export function HistorySyncRow() {
  const t = useT()
  const mode = useStore((s) => s.historyMode)
  const load = useStore((s) => s.loadHistoryMode)
  const setMode = useStore((s) => s.setHistoryMode)
  const offer = useStore((s) => s.offerHistoryAgain)

  useEffect(() => {
    if (mode === null) void load()
  }, [mode, load])

  return (
    <SettingRow label={t('settings.general.historySync.label')} teach={t('settings.general.historySync.teach')}>
      <Button small onClick={() => void offer()}>
        {t('settings.general.historySync.scan')}
      </Button>
      <Switch
        on={mode === 'auto'}
        disabled={mode === null}
        ariaLabel={t('settings.general.historySync.label')}
        onChange={(on) => {
          log('write', { scope: 'app', key: 'historySync', value: on })
          setMode(on ? 'auto' : 'off')
        }}
      />
    </SettingRow>
  )
}
