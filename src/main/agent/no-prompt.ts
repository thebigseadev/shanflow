// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

export async function* noPrompt(closed: Promise<void>): AsyncGenerator<SDKUserMessage> {
  await closed
}
