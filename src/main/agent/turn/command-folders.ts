// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HookCallback, HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk'
import { SHELL_TOOLS } from '@shared/tool-kind'
import { isDestructive } from '../../tool-danger'

export class CommandFolders {
  private readonly byCall = new Map<string, string>()

  private readonly note: HookCallback = async (input) => {
    if (input.hook_event_name === 'PreToolUse' && isDestructive(input.tool_name, input.tool_input as Record<string, unknown>))
      this.byCall.set(input.tool_use_id, input.cwd)
    return { continue: true }
  }

  public readonly hook: HookCallbackMatcher = { matcher: [...SHELL_TOOLS, 'Monitor'].join('|'), hooks: [this.note] }

  public take(toolUseId: string): string | undefined {
    const cwd = this.byCall.get(toolUseId)
    this.byCall.delete(toolUseId)
    return cwd
  }
}
