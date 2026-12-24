// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserProfile } from '@shared/protocol'
import { CHROME_EXT_SERVER } from '../../app-mcp-names'
import type { ChromeToolDeps } from '../../browser/chrome/tools'
import { turnEnded, type SessionOf } from './browser-cards'
import type { SessionSeat } from './extension-card'
import type { TurnGates } from './turn-seams'

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

function named(profiles: readonly BrowserProfile[], wanted: string): BrowserProfile | undefined {
  const byLabel = profiles.find((p) => same(p.label, wanted))
  const byName = profiles.filter((p) => p.name && same(p.name, wanted))
  return byLabel ?? (byName.length === 1 ? byName[0] : undefined)
}

const quoted = (profiles: readonly BrowserProfile[]): string => profiles.map((p) => `"${p.label}"`).join(', ')

const OTHER_NAMES = "The user may see other names for these browsers, so if they mention one you don't know, don't say it doesn't exist: ask which of these it is."

export interface ProfileLists {
  known: () => readonly BrowserProfile[]
  on: (sessionId: string) => readonly BrowserProfile[]
}

export function profileRequests(
  gates: TurnGates,
  sessionOf: SessionOf,
  seat: SessionSeat,
  { known, on }: ProfileLists
): Pick<ChromeToolDeps, 'switchBrowser' | 'browsers'> {
  return {
    browsers: (sessionId) => {
      if (known().length < 2) return undefined
      const now = seat.now(sessionId)
      const used = 'profile' in now ? now.profile : undefined
      const others = on(sessionId).filter((p) => p.id !== used?.id)
      const using = used ? `This conversation uses the browser "${used.label}".` : ''
      return [using, others.length ? `Others it may use: ${quoted(others)}. ${OTHER_NAMES}` : ''].filter(Boolean).join(' ') || undefined
    },
    switchBrowser: async (sessionId, wanted, signal) => {
      const allowed = on(sessionId)
      const profile = named(known(), wanted)
      if (!profile) return `You know no browser named "${wanted}". This conversation may use: ${quoted(allowed)}. ${OTHER_NAMES}`
      if (!allowed.some((p) => p.id === profile.id)) return `${profile.label} is off for this project. Tell the user: turn it on in Settings › Project › Browser.`
      const now = seat.now(sessionId)
      const used = 'profile' in now ? now.profile : undefined
      if (used?.id === profile.id) return undefined
      const outcome = await gates.requestPermission(sessionId, sessionOf(sessionId)?.projectPath ?? '', {
        toolName: `mcp__${CHROME_EXT_SERVER}__tabs_context`,
        input: { browser: profile.label },
        signal: turnEnded(signal),
        foreign: true,
        approval: { approvalKind: 'browserProfile', summary: profile.label, detail: used?.label ?? '' }
      })
      if (outcome.decision !== 'allow' || !seat.take(sessionId, profile.id)) return `The user didn't allow ${profile.label} in this conversation. Don't ask for it again unless they mention it.`
      gates.extensionAsks?.forget(sessionId)
      return undefined
    }
  }
}
