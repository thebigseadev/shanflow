// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { z, ZodRawShape } from 'zod'
import type { AgentEngine, PermissionMode } from '@shared/protocol'
import type { AppToolImage, BrowserAgent, BrowserToolContext, ScriptAnswer, ScriptAsk, SiteAnswer, SiteAsk, UploadAnswer, UploadAsk } from '../../ports'
import type { BrowserToolName } from './descriptions'

export type ToolInput<S extends ZodRawShape> = z.infer<z.ZodObject<S>>

export interface ToolOutput {
  text: string
  image?: AppToolImage | undefined
}

export interface BrowserToolSpec<S extends ZodRawShape = ZodRawShape> {
  name: BrowserToolName
  description: string
  shape: S
  annotations: { title: string; readOnlyHint?: boolean; openWorldHint: false }
  planSafe(input: ToolInput<S>): boolean
  run(ctx: BrowserToolContext, input: ToolInput<S>, agent: BrowserAgent): Promise<ToolOutput>
}

export interface BrowserToolDeps {
  engineOf(sessionId: string): AgentEngine
  modeOf(sessionId: string): PermissionMode | undefined
  looksFreely(sessionId: string): boolean
  askSite(sessionId: string, ask: SiteAsk, signal: AbortSignal): Promise<SiteAnswer>
  askScript(sessionId: string, ask: ScriptAsk, signal: AbortSignal): Promise<ScriptAnswer>
  askUpload(sessionId: string, ask: UploadAsk, signal: AbortSignal): Promise<UploadAnswer>
}

export function browserTool<S extends ZodRawShape>(spec: BrowserToolSpec<S>): BrowserToolSpec<S> {
  return spec
}

export const always = (): boolean => true
export const never = (): boolean => false
