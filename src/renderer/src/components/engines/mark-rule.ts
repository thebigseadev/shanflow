// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import { enginesMixed, sessionEngine } from '@shared/codex'
import type { KnownAuth } from '../../store/engine-ready'

type MarkRule = (sessions: readonly Session[], auth: KnownAuth) => boolean
export const MARK_RULES = {
  sessions: (sessions) => sessions.some((s) => sessionEngine(s) !== sessionEngine(sessions[0]!)),
  signIn: (_sessions, auth) => enginesMixed(auth)
} satisfies Record<string, MarkRule>
export const markRule: MarkRule = MARK_RULES.signIn
