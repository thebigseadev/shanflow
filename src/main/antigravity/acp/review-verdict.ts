// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { classOf, type ToolClass } from '../approvals'
import type { ToolRef } from '../step-types'
import type { AcpPayload } from './acp-step'
import type { ReadFence } from './read-fence'

const LOOKS: ReadonlySet<ToolClass> = new Set(['read', 'web'])
const MAY_CHANGE: ReadonlySet<ToolClass> = new Set(['edit', 'command', 'workflow', 'mcp', 'unknown'])

export function reviewVerdict(fence: ReadFence, call: AcpPayload, tool: ToolRef, looksFreely = false): 'allow' | 'deny' | undefined {
  const cls = classOf(tool)
  if (looksFreely && LOOKS.has(cls)) return 'allow'
  if (!MAY_CHANGE.has(cls)) return undefined
  return cls === 'command' && fence.allows(call) ? 'allow' : 'deny'
}
