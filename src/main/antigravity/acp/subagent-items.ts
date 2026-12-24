// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { agyModelId } from '@shared/antigravity'
import type { HistoryItem, SubAgentMeta } from '@shared/protocol'
import { startedAgent, type AgySubAgents, type RanOn } from '../local/sub-agents'
import { itemIdsOf, type LedgerEntry } from '../item-ids'
import { historyFromSteps } from '../replay'
import type { AcpPayload, AcpStep } from './acp-step'
import { importedEntries } from './agy-imports'
import { resultText } from './tool-map'

export const AGY_SUB_AGENT_TOOL = 'invoke_subagent'

const inputOf = (acp: AcpPayload, key: string): string => {
  const v = (acp.rawInput as Record<string, unknown> | null | undefined)?.[key]
  return typeof v === 'string' ? v : ''
}

export const subAgentRole = (acp: AcpPayload): string => inputOf(acp, 'Role') || inputOf(acp, 'TypeName') || 'Sub-agent'
export const subAgentPrompt = (acp: AcpPayload): string => inputOf(acp, 'Prompt')

export function subAgentItems(steps: readonly AcpStep[], cwd: string, running: boolean): HistoryItem[] {
  const shown = running && steps.at(-1)?.type === 'TEXT_RESPONSE' ? steps.slice(0, -1) : steps
  return historyFromSteps(shown, { cwd, entries: importedEntries(shown), records: [], ...(running ? { running: true as const } : {}) })
}

export interface SubAgentRunsOf {
  steps: readonly AcpStep[]
  entries: readonly LedgerEntry[]
  parentAgyId: string | undefined
  cwd: string
  running: boolean
}

interface Started {
  itemId: string
  agentId: string
  acp: AcpPayload
}

function startedIn(agents: AgySubAgents, c: SubAgentRunsOf): Started[] {
  const ids = itemIdsOf(c.steps, c.entries)
  return c.steps.flatMap(({ id, acp }) => {
    if (acp?.name !== AGY_SUB_AGENT_TOOL) return []
    const agentId = startedAgent(resultText(acp)) ?? startedAgent((c.parentAgyId && agents.answerTo(c.parentAgyId, acp.toolCallId)) || '')
    return agentId ? [{ itemId: ids.get(id) ?? id, agentId, acp }] : []
  })
}

export function subAgentsRanOn(agents: AgySubAgents, c: SubAgentRunsOf): Map<string, RanOn | undefined> {
  return new Map(startedIn(agents, c).map(({ itemId, agentId }) => [itemId, agents.ranOn(agentId)]))
}

export function subAgentMeta(agents: AgySubAgents, c: SubAgentRunsOf): Record<string, SubAgentMeta> {
  return Object.fromEntries([...subAgentsRanOn(agents, c)].map(([id, on]) => [id, on ? { model: agyModelId(on.model) } : {}]))
}

export function subAgentRuns(agents: AgySubAgents, c: SubAgentRunsOf): Record<string, HistoryItem[]> {
  const runs: Record<string, HistoryItem[]> = {}
  for (const { itemId, agentId, acp } of startedIn(agents, c)) {
    const steps = agents.steps(agentId)
    if (!steps) continue
    const items = subAgentItems(steps, c.cwd, c.running && agents.running(agentId))
    const prompt = subAgentPrompt(acp)
    runs[itemId] = prompt && !items.some((i) => i.kind === 'user') ? [{ kind: 'user', id: `${agentId}:prompt`, text: prompt }, ...items] : items
    agents.forget(agentId)
  }
  return runs
}
