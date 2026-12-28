// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { BrowserWindow, Notification } from 'electron'
import type { AgentEngine, EngineAuth, NearLimitWarning } from '@shared/protocol'
import type { CodexEnginePort } from '../../ports'
import { ENGINE_NAME } from '@shared/codex'
import { namedNearLimitEngine, nearLimitNotice } from '@shared/near-limit'
import { mainT } from '../../i18n/main-translator'
import { reopenMainWindow } from '../../windows/main-window'

const shown = new Map<AgentEngine, Notification>()

export function nearLimitNotifier(
  codex: Pick<CodexEnginePort, 'onAuthChanged'> | undefined,
  enabled: () => boolean
): (warnings: readonly NearLimitWarning[]) => void {
  const auth: { codex?: EngineAuth } = {}
  codex?.onAuthChanged((next) => (auth.codex = next))
  return (warnings) => {
    for (const [engine, group] of byEngine(warnings)) notifyNearLimit(engine, group, enabled(), namedNearLimitEngine(engine, auth))
  }
}

function byEngine(warnings: readonly NearLimitWarning[]): Map<AgentEngine, NearLimitWarning[]> {
  const groups = new Map<AgentEngine, NearLimitWarning[]>()
  for (const w of warnings) groups.set(w.engine, [...(groups.get(w.engine) ?? []), w])
  return groups
}

function notifyNearLimit(engine: AgentEngine, warnings: readonly NearLimitWarning[], enabled: boolean, named: AgentEngine | undefined): void {
  if (process.env.E2E_HEADLESS === '1' || BrowserWindow.getFocusedWindow()) return
  if (!enabled || !Notification.isSupported()) return
  const { title, body } = nearLimitNotice(mainT(), warnings, Date.now(), named && ENGINE_NAME[named])
  const notice = new Notification({ title, body })
  shown.set(engine, notice)
  notice.on('click', () => reopenMainWindow('near-limit notice click'))
  notice.show()
}
