// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../store'
import { asideAt } from '../store/aside-selectors'
import { PanelGuard } from './dock/PanelGuard'
import { AsidesPanel } from './asides/AsidesPanel'
import { useT } from '../i18n'

export function AsidesView() {
  const activeId = useStore((s) => s.activeId)
  const at = useStore(asideAt)
  if (!at || !activeId) return null
  return (
    <PanelGuard tool="asides" at={at}>
      <AsidesPanel key={activeId} sessionId={activeId} placement={at} />
    </PanelGuard>
  )
}

export function AsidesDock() {
  const activeId = useStore((s) => s.activeId)
  const t = useT()
  if (!activeId) return <div className="ov-empty">{t('chrome.details.noSession')}</div>
  return <AsidesPanel key={activeId} sessionId={activeId} placement="dock" />
}
