// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { sessionEngine } from '@shared/engines'
import type { Translator } from '@shared/i18n'
import type { AgentEvent, PermissionMode, Session, SessionOptions, SupportedModel, ThinkingMode } from '@shared/protocol'
import type { PhoneOnlyHandlers } from './rpc-router'
import { desktopOnly } from './call-error'
import { choicesFor, phoneMay } from './session-choices'

export interface Phase4HandlerDeps {
  session(id: string): Session | undefined
  optionsOf(session: Session): Pick<SessionOptions, 'model' | 'thinking' | 'permissionMode'>
  models(): Promise<SupportedModel[]>
  t: Translator['t']
  saveOptions(sessionId: string, patch: { model?: string; thinking?: ThinkingMode }): void
  setMode(sessionId: string, mode: PermissionMode): { appliesNextTurn: boolean }
  running(sessionId: string): boolean
  emit(e: AgentEvent): void
}

export function phase4Handlers(d: Phase4HandlerDeps): Pick<PhoneOnlyHandlers, 'getSessionChoices' | 'setSessionChoice'> {
  return {
    getSessionChoices: async (sessionId) => {
      const session = d.session(sessionId)!
      return choicesFor(sessionEngine(session), { ...d.optionsOf(session), readOnly: session.readOnly }, await d.models(), d.t)
    },
    setSessionChoice: async (sessionId, choice, phone) => {
      if ('mode' in choice) {
        const session = d.session(sessionId)!
        if (!phoneMay(sessionEngine(session), session, choice.mode)) throw desktopOnly('this mode is set on the computer')
        const applied = d.setMode(sessionId, choice.mode)
        d.emit({ type: 'sessions.refreshed' })
        const note = { id: `phone-mode:${randomUUID()}`, kind: 'mode' as const, mode: choice.mode, asked: choice.mode, refused: false, phone }
        d.emit({ type: 'note.added', sessionId, note })
        return applied
      }
      d.saveOptions(sessionId, 'model' in choice ? { model: choice.model } : { thinking: choice.effort })
      d.emit({ type: 'sessions.refreshed' })
      return { appliesNextTurn: d.running(sessionId) }
    }
  }
}
