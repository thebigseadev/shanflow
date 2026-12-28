// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import { BROWSER_SERVER } from '../../app-mcp-names'
import { clip } from '../../browser/errors'
import { isMoneySite } from '../../browser/money-sites'
import { isSecretFile } from '../../browser/page-files'
import type { BrowserToolDeps } from '../../browser/tools'
import type { TurnGates } from './turn-seams'

const CARD_URL_CHARS = 1000

export type SessionOf = (sessionId: string) => Session | undefined

export function siteCard(
  gates: TurnGates,
  sessionOf: SessionOf,
  server = BROWSER_SERVER,
  profileOf: (sessionId: string) => string | undefined = () => undefined
): BrowserToolDeps['askSite'] {
  return async (sessionId, ask, signal) => {
    const session = sessionOf(sessionId)
    const browserProfile = profileOf(sessionId)
    const outcome = await gates.requestPermission(sessionId, session?.projectPath ?? '', {
      toolName: `mcp__${server}__${ask.tool}`,
      input: { url: ask.url },
      signal: turnEnded(signal),
      approval: {
        approvalKind: 'browserSite',
        summary: ask.host,
        detail: clip(ask.url, CARD_URL_CHARS),
        ...(browserProfile && { browserProfile }),
        ...(isMoneySite(ask.host) && { movesMoney: true })
      }
    })
    if (outcome.decision !== 'allow') return 'deny'
    return outcome.scope === 'turn' || outcome.scope === 'session' ? outcome.scope : 'once'
  }
}

export function scriptCard(gates: TurnGates, sessionOf: SessionOf, server = BROWSER_SERVER): BrowserToolDeps['askScript'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${server}__javascript_tool`,
      input: { text: ask.code },
      signal: turnEnded(signal),
      approval: { approvalKind: 'browserScript', summary: ask.host, detail: ask.code }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

export function uploadCard(gates: TurnGates, sessionOf: SessionOf, server = BROWSER_SERVER): BrowserToolDeps['askUpload'] {
  return async (sessionId, ask, signal) => {
    const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
      toolName: `mcp__${server}__file_upload`,
      input: { paths: [...ask.paths] },
      signal: turnEnded(signal),
      ...(ask.paths.some(isSecretFile) && { danger: 'reads-secrets' as const }),
      approval: { approvalKind: 'browserUpload', summary: ask.host, detail: ask.paths.join('\n') }
    })
    return outcome.decision === 'allow' ? 'once' : 'deny'
  }
}

export function turnEnded(signal: AbortSignal): AbortSignal {
  const ended = new AbortController()
  if (signal.aborted) ended.abort('turn-ended')
  else signal.addEventListener('abort', () => ended.abort('turn-ended'), { once: true })
  return ended.signal
}
