// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { tool } from '@anthropic-ai/claude-agent-sdk'
import type { AppToolDef, AppToolServer } from '../ports/app-tool-host'
import { toolResult } from '../app-tool-reply'

function signalOf(server: string, extra: unknown): AbortSignal {
  if (typeof extra === 'object' && extra !== null && 'signal' in extra && extra.signal instanceof AbortSignal) {
    return extra.signal
  }
  throw new Error(`${server}: tool call without an abort signal`)
}

export function sdkTools(server: AppToolServer, sessionId: string) {
  return server.tools.map((def: AppToolDef) =>
    tool(
      def.name,
      (server.startOfDescription?.(sessionId, def.name) ?? '') + def.description,
      def.shape,
      async (args, extra) => toolResult(await server.call(sessionId, def.name, args, signalOf(server.name, extra))),
      { annotations: def.annotations, ...(def.alwaysLoad ? { alwaysLoad: true } : {}) }
    )
  )
}
