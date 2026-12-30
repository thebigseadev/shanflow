// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import type { AppToolServer } from '../ports/app-tool-host'
import type { CompactNoteHost } from '../ports/compact-note'
import { MESSAGE_BUS_SERVER } from '../app-mcp-names'
import { sdkTools } from './app-tool-sdk'
import { registerCompactNote } from './compact-note-tool'
import type { NotePause } from './turn/note-pause'

export function createMessageBus(appTools: readonly AppToolServer[], sessionId: string, compactNote?: { rules: CompactNoteHost; pause: NotePause }) {
  const bus = appTools.filter((server) => server.name === MESSAGE_BUS_SERVER)
  const server = createSdkMcpServer({
    name: MESSAGE_BUS_SERVER,
    version: '1.0.0',
    tools: bus.flatMap((server) => sdkTools(server, sessionId))
  })
  if (compactNote) registerCompactNote(server.instance, compactNote.rules, compactNote.pause, sessionId)
  return server
}
