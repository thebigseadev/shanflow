// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { AppToolRefusals, AppToolServer } from '../ports/app-tool-host'
import { toolResult } from '../app-tool-reply'
import { UNAVAILABLE } from './guard'
import type { Lease } from './leases'

export const CHILD_REFUSAL = 'Only the main conversation can use the message bus. Return what you want sent to it.'
export const DETACHED_REFUSAL = UNAVAILABLE

const BUS_REFUSALS: AppToolRefusals = { child: CHILD_REFUSAL, detached: DETACHED_REFUSAL }

export const refusalsOf = (server: AppToolServer): AppToolRefusals => server.refusals ?? BUS_REFUSALS

export type McpLease = Lease<StreamableHTTPServerTransport>

const refuse = (text: string): CallToolResult => ({ ...toolResult(text), isError: true })

export async function openMcpSession(lease: McpLease, server: AppToolServer): Promise<StreamableHTTPServerTransport> {
  const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
    sessionIdGenerator: randomUUID,
    onsessioninitialized: (id) => void lease.sessions.set(id, transport),
    onsessionclosed: (id) => void lease.sessions.delete(id)
  })
  const mcp = new McpServer({ name: server.name, version: '1.0.0' })
  const refusals = refusalsOf(server)
  for (const def of server.tools.filter((t) => !lease.hides(t.name))) {
    const description = (server.startOfDescription?.(lease.sessionId, def.name) ?? '') + def.description
    const config = { description, inputSchema: def.shape, annotations: def.annotations }
    mcp.registerTool(def.name, config, async (args, extra) => {
      if (!lease.admits(extra._meta)) return refuse(refusals.child)
      if (!lease.attached()) return refuse(refusals.detached)
      const early = lease.earlyResult(server.name, def.name, args)
      if (early) return toolResult(await early)
      return toolResult(await server.call(lease.sessionId, def.name, args, extra.signal))
    })
  }
  await mcp.connect(transport as Transport)
  return transport
}
