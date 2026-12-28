// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TerminalInfo } from '@shared/protocol'
import { useStore } from '../../../store'
import { onEscape } from '../../lib/overlay/escape'
import { useDismiss } from '../../lib/overlay/useDismiss'
import { useConfirmKeys } from '../../lib/overlay/useConfirmKeys'
import { disposeHost } from './termHosts'
import { useT } from '../../../i18n'
import { richFormat } from '../../../i18n/rich'
import { Button } from '../../controls'

export function useKill(info: TerminalInfo): { ask: () => Promise<void>; asking: boolean; sheet: React.JSX.Element | null } {
  const killTerminal = useStore((s) => s.killTerminal)
  const [asking, setAsking] = useState<{ command: string | null } | null>(null)
  const kill = (): void => {
    setAsking(null)
    disposeHost(info.terminalId)
    killTerminal(info.projectId, info.terminalId)
  }
  const ask = async (): Promise<void> => {
    if (info.exit) return kill()
    const command = await window.api.terminalCommand(info.terminalId).catch(() => null)
    setAsking({ command })
  }
  const sheet = asking && (
    <KillConfirm name={info.name} command={asking.command} onKill={kill} onCancel={() => setAsking(null)} />
  )
  return { ask, asking: asking !== null, sheet }
}

export function KillConfirm({
  name,
  command,
  onKill,
  onCancel
}: {
  name: string
  command: string | null
  onKill: () => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useDismiss(true, ref, onCancel)
  useConfirmKeys(ref, true)
  return createPortal(
    <div className="exit-scrim">
      <div
        className="sheet kill-confirm"
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-b`}
        onKeyDown={onEscape(onCancel)}
      >
        <div className="sheet-head">
          <b id={`${id}-t`}>{t('files.terminal.kill.title', { name })}</b>
        </div>
        <div className="sheet-body" id={`${id}-b`}>
          {command
            ? richFormat((m) => t('files.terminal.kill.running', m), { command: <code>{command}</code> })
            : t('files.terminal.kill.body')}
        </div>
        <div className="sheet-actions">
          <Button variant="default" keys={{ key: 'Escape' }} autoFocus onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" data-tip={t('files.terminal.kill.tip')} onClick={onKill}>
            {t('files.terminal.kill.button')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
