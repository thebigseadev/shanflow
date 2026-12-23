// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import { lastKnownAuth } from '../../store/engine-ready'
import { ENGINE_MARK } from '../icons'
import { markRule } from './mark-rule'
import { useT } from '../../i18n'

export function useEngineMarks(): boolean {
  const [sessions, archived] = useStore(useShallow((s) => [s.sessions, s.archivedSessions] as const))
  const auth = useStore(useShallow(lastKnownAuth))
  return markRule(sessions.concat(archived), auth)
}

export function EngineMark({ engine, className }: { engine: AgentEngine; className: string }) {
  const Mark = ENGINE_MARK[engine]
  const t = useT()
  return (
    <>
      <Mark className={className} aria-hidden="true" />
      <span className="vh"> · {t('chrome.engine.session', { engine: ENGINE_NAME[engine] })}</span>
    </>
  )
}
