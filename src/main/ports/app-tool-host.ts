// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ZodRawShape } from 'zod'

export interface AppToolDef {
  waitsOnUser?: true
  name: string
  description: string
  shape: ZodRawShape
  annotations: { title: string; readOnlyHint?: boolean; openWorldHint?: boolean }
  alwaysLoad?: boolean
}

export interface AppToolImage {
  data: string
  mimeType: string
}

export interface AppToolReply {
  text: string
  images?: AppToolImage[]
  error?: string
}

export interface AppToolRefusals {
  child: string
  detached: string
}

export interface AppToolServer {
  name: string
  tools: readonly AppToolDef[]
  refusals?: AppToolRefusals
  waitsOnUser?(originSessionId: string): boolean
  startOfDescription?(originSessionId: string, tool: string): string
  call(
    originSessionId: string,
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal
  ): Promise<string | AppToolReply>
}

export interface AppToolEndpoint {
  url: string
  headers: Readonly<Record<string, string>>
}

export type CallerCheck = (meta: Readonly<Record<string, unknown>> | undefined) => boolean

export type EarlyResult = (server: string, tool: string, args: Readonly<Record<string, unknown>>) => Promise<string | AppToolReply> | undefined

export interface AppToolLease {
  readonly endpoint: AppToolEndpoint
  endpointFor(server: string): AppToolEndpoint | undefined
  attach(runId: string): void
  detach(runId: string): void
  admit(check: CallerCheck): void
  hide(tools: readonly string[]): void
  early(take: EarlyResult): void
  revoke(): void
}

export interface AppToolHost {
  serve(server: AppToolServer): void
  lease(sessionId: string): Promise<AppToolLease>
  revokeSession(sessionId: string): void
  close(): Promise<void>
}
