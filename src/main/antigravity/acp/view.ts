// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ActionCard, FileChange } from '@shared/protocol'
import { readImageData } from '../../allowed-root'
import { resultLabel, summarize } from '../../tool-format'
import type { ToolRef } from '../step-types'
import { AGY_PLAN_HANDBACK_TOOL, AGY_PLAN_HANDOFF_TOOL } from '@shared/tool-kind'
import { arg, handOffText, isAppServer, textChangeOf, toolCard, type ToolOutcome } from '../step-cards'
import { AGY_FINISH_TOOL } from '../workflows'
import type { StepView, ViewCtx } from '../steps'
import type { AcpPayload, AcpStep, AcpStepUpdate } from './acp-step'
import { imageDataUrl } from '../images'
import { diffOf, exitCodeOf, mcpRefOf, resultText } from './tool-map'

const FILE_OPS: Record<string, string> = { delete_file: 'Delete', move_file: 'Move' }

const SHOWING_LINES = /^Showing lines \d+-\d+ of \d+\n/

const firstLine = (text: string | undefined): string => (text ?? '').split('\n', 1)[0]?.trim() ?? ''

export function acpViewOf(step: AcpStep | AcpStepUpdate, id: string, ctx: ViewCtx): StepView {
  const { acp } = step
  const tool = acp && (mcpRefOf(acp) ?? step.tool)
  if (!acp || !tool) return { kind: 'hidden' }
  if (isPlanCall(tool)) return { kind: 'plan', args: tool.args, ok: step.status === 'DONE' }
  if (isOwnPlanCall(tool)) return { kind: 'plan', args: { items: planItemsOf(tool.args.steps) }, ok: step.status === 'DONE' }
  return { kind: 'tool', card: cardOf(id, tool, acp), outcome: outcomeOf(step, tool, acp, ctx.cwd) }
}

const isPlanCall = (tool: ToolRef): boolean => tool.name === 'update_plan' && isAppServer(tool.serverName)

const isOwnPlanCall = (tool: ToolRef): boolean => tool.name === 'update_steps' && !tool.serverName

const STEP_STATUS: Record<string, string> = { done: 'completed', in_progress: 'in_progress' }

function planItemsOf(steps: unknown): { content: unknown; status: string }[] {
  if (!Array.isArray(steps)) return []
  return steps.map((s: Record<string, unknown>) => ({ content: s?.title, status: STEP_STATUS[String(s?.status)] ?? 'pending' }))
}

function cardOf(id: string, tool: ToolRef, acp: AcpPayload): ActionCard {
  const op = tool.serverName ? undefined : FILE_OPS[tool.name]
  if (op === undefined) return toolCard(id, isCreation(tool, acp) ? { ...tool, name: 'create_file' } : tool, String(tool.args.title ?? ''))
  const subtitle = summarize('Edit', { file_path: arg(tool, 'path') })
  return { id, kind: 'edit', name: op, tool: op, subtitle, destructive: op === 'Delete', status: 'running' }
}

function isCreation(tool: ToolRef, acp: AcpPayload): boolean {
  const diff = diffOf(acp.content)
  return tool.name === 'edit_file' && !tool.serverName && diff !== undefined && diff.oldText == null
}

function outcomeOf(step: AcpStep | AcpStepUpdate, tool: ToolRef, acp: AcpPayload, cwd: string): ToolOutcome | undefined {
  switch (step.status) {
    case 'DONE':
      return doneOutcome(tool, acp, cwd)
    case 'CANCELED':
      return { status: 'error', resultLabel: 'interrupted' }
    case 'ERROR':
      return errorOutcome(step.error, tool, acp)
    default:
      return undefined
  }
}

function errorOutcome(error: string | undefined, tool: ToolRef, acp: AcpPayload): ToolOutcome {
  const resultLabel = firstLine(error) || 'failed'
  const output = tool.name === 'run_command' && !tool.serverName ? resultText(acp) : ''
  return output ? { status: 'error', output, replace: true, resultLabel } : { status: 'error', resultLabel }
}

const NO_OUTPUT: ReadonlySet<string> = new Set(['delete_file', 'move_file', AGY_FINISH_TOOL, 'invoke_subagent'])

function doneOutcome(tool: ToolRef, acp: AcpPayload, cwd: string): ToolOutcome {
  if (tool.serverName) return mcpDone(acp)
  if (NO_OUTPUT.has(tool.name)) return { status: 'done' }
  switch (tool.name) {
    case 'run_command':
      return commandOutcome(acp)
    case 'edit_file':
      return { status: 'done', diff: diffChange(acp, cwd) }
    case 'view_file':
      return fileRead(tool, acp, cwd)
    case 'search_directory':
      return { status: 'done', resultLabel: resultLabel('search', resultText(acp)) }
    case 'read_url_content':
    case 'search_web':
      return { status: 'done', resultLabel: firstLine(resultText(acp)) || undefined }
    case AGY_PLAN_HANDOFF_TOOL:
    case AGY_PLAN_HANDBACK_TOOL:
      return { status: 'done', output: handOffText(tool) || undefined }
    default:
      return generic(acp)
  }
}

function fileRead(tool: ToolRef, acp: AcpPayload, cwd: string): ToolOutcome {
  const image = readImageData(resolve(cwd, arg(tool, 'path')))
  if (image) return { status: 'done', images: [image] }
  return { status: 'done', resultLabel: resultLabel('read', resultText(acp).replace(SHOWING_LINES, '')) }
}

function mcpDone(acp: AcpPayload): ToolOutcome {
  const images = imageLinks(acp).flatMap((l) => imageDataUrl(l.path, l.mimeType) ?? [])
  return { status: 'done', output: resultText(acp) || undefined, ...(images.length ? { images } : {}) }
}

function generic(acp: AcpPayload): ToolOutcome {
  const imagePath = imageOf(acp)
  if (imagePath !== undefined) return { status: 'done', imagePath }
  return { status: 'done', output: resultText(acp) || undefined }
}

function commandOutcome(acp: AcpPayload): ToolOutcome {
  const code = exitCodeOf(acp.rawOutput)
  const failed = code !== undefined && code !== 0
  return { status: failed ? 'error' : 'done', output: resultText(acp), replace: true, ...(failed ? { resultLabel: `exit ${code}` } : {}) }
}

function diffChange(acp: AcpPayload, cwd: string): FileChange | undefined {
  const diff = diffOf(acp.content)
  return diff && textChangeOf(diff.path, cwd, diff.oldText ?? null, diff.newText)
}

const imageOf = (acp: AcpPayload): string | undefined => imageLinks(acp)[0]?.path

function imageLinks(acp: AcpPayload): { path: string; mimeType: string }[] {
  return acp.content.flatMap((c) => {
    if (c.type !== 'content' || c.content.type !== 'resource_link') return []
    const { uri, mimeType } = c.content
    return mimeType?.startsWith('image/') && uri.startsWith('file:') ? [{ path: fileURLToPath(uri), mimeType }] : []
  })
}
