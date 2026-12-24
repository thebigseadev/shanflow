// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ownRoot, sessionRoot, type Session } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import type { Ports } from '../ports'
import { transcriptPath } from '../transcript'
import { claudeCreates } from './claude-creates'
import type { Made } from './created-links'
import { historyCreates } from './history-creates'

export const savedCreates =
  (transcripts: Pick<Ports['transcripts'], 'getHistory'>) =>
  async (session: Session): Promise<Made[] | null> => {
    const { agentSessionId } = session
    if (!agentSessionId) return null
    if (isClaudeSession(session)) return claudeCreates(transcriptPath(ownRoot(session), agentSessionId))
    const { items } = await transcripts.getHistory(sessionRoot(session), agentSessionId, { all: true })
    return historyCreates(items, session.createdAt)
  }
