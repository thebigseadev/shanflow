// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { logger } from '../platform/logger'
import type { CompactNoteHost } from '../ports/compact-note'

export const COMPACT_NOTE_ADD_ON = 'shanflow-compact'

const ASK = z.discriminatedUnion('step', [
  z.object({ step: z.literal('due'), tokens: z.number(), compactsAt: z.number().optional() }),
  z.object({ step: z.literal('done'), ok: z.boolean(), reason: z.string().optional(), tokens: z.number().optional() }),
  z.object({ step: z.literal('use'), tokens: z.number(), note: z.string(), keep: z.number() }),
  z.object({ step: z.literal('again') })
])
type Ask = z.infer<typeof ASK>

const rlog = logger('agent/compact-note')

function answer(rules: CompactNoteHost, ask: Ask, log: (line: string) => void): object {
  switch (ask.step) {
    case 'due': {
      const plan = rules.due(ask)
      if ('prompt' in plan) log(`writing a note at ${ask.tokens} tokens, the engine compacts at ${ask.compactsAt}`)
      return plan
    }
    case 'done':
      log(ask.ok ? `note ready, ${ask.tokens ?? '?'} tokens` : `note failed: ${ask.reason ?? 'unknown'}`)
      rules.done(ask)
      return {}
    case 'use': {
      const use = rules.use(ask)
      log(use ? `the note is used, ${ask.keep} messages kept` : 'the note is not used')
      return use ?? {}
    }
    case 'again':
      log('the add-on asked for its note again')
      return rules.again() ?? {}
  }
}

export function registerCompactNote(server: ReturnType<typeof createSdkMcpServer>['instance'], rules: CompactNoteHost, sessionId: string): void {
  const log = (line: string): void => rlog.info(`[${sessionId.slice(0, 8)}] ${line}`)
  server.registerTool(
    'compact_note',
    { description: "The app's side of its compaction add-on.", inputSchema: { ask: ASK }, _meta: { ui: { visibility: ['app'] } } },
    async ({ ask }) => ({ content: [{ type: 'text', text: JSON.stringify(answer(rules, ask, log)) }] })
  )
}
