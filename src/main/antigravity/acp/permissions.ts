// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isAbsolute } from 'node:path'
import type { PermissionMode } from '@shared/protocol'
import type { AppToolReply, StartTurnParams } from '../../ports'
import { classOf, decide, type DecideCtx, type ToolClass } from '../approvals'
import { localPath } from '../folder-paths'
import type { ToolDecideParams, ToolRef } from '../step-types'
import type { AcpPayload } from './acp-step'
import type { AgyProfile } from './agy-profile'
import type { ReadFence } from './read-fence'
import { reviewVerdict } from './review-verdict'
import { diffsOf, folderNamed, namedPaths, toolNameOf, toolRefOf, type ToolDiff } from './tool-map'
import type {
  PermissionOption,
  PermissionOptionKind,
  PermissionOutcome,
  PermissionRequest,
  ToolCallFields
} from './wire/types'

export type Verdict = 'allow' | 'deny' | 'cancelled'

export const CANCELLED: PermissionOutcome = { outcome: 'cancelled' }

const WANTED: Record<Exclude<Verdict, 'cancelled'>, PermissionOptionKind> = { allow: 'allow_once', deny: 'reject_once' }

export function outcomeFor(options: readonly PermissionOption[], verdict: Verdict): PermissionOutcome {
  if (verdict === 'cancelled') return CANCELLED
  const option = options.find((o) => o.kind === WANTED[verdict])
  return option ? { outcome: 'selected', optionId: option.optionId } : CANCELLED
}

export function payloadOf(known: AcpPayload | undefined, call: { toolCallId: string } & ToolCallFields): AcpPayload {
  const title = call.title ?? known?.title ?? ''
  const rawInput = call.rawInput ?? known?.rawInput
  return {
    toolCallId: call.toolCallId,
    kind: call.kind ?? known?.kind ?? 'other',
    title,
    name: toolNameOf(title, rawInput),
    rawInput,
    content: call.content ?? known?.content ?? [],
    locations: call.locations ?? known?.locations ?? [],
    status: call.status ?? known?.status ?? 'pending'
  }
}

export function decideTool(p: AcpPayload, toolNames: AgyProfile['toolNames']): ToolRef {
  const tool = toolRefOf(p, toolNames)
  if (!NAMES_FILES.has(classOf(tool))) return tool
  const place = placer(folderNamed(p.rawInput))
  const [first, ...more] = tool.name === 'edit_file' ? diffsOf(p.content).map((d) => diffRef(d, place)) : []
  const destination = tool.name === 'move_file' ? p.locations[1]?.path : undefined
  const path = tool.args.file_path
  const main = first ?? { ...tool, args: { ...tool.args, ...(typeof path === 'string' ? { file_path: place(path) } : {}), ...(destination ? { destination: place(destination) } : {}) } }
  const listed = new Set([main, ...more].flatMap((t) => [t.args.file_path, t.args.destination]))
  const rest = new Set(namedPaths(p).flat().filter(Boolean).map((named) => place(String(named))))
  const name = tool.name === 'move_file' ? 'edit_file' : tool.name
  const also = [...more, ...[...rest].filter((named) => !listed.has(named)).map((file_path) => ({ name, args: { file_path } }))]
  return also.length ? { ...main, also } : main
}

const NAMES_FILES: ReadonlySet<ToolClass> = new Set(['read', 'edit'])

const placer = (folder: string | undefined) => (path: string): string =>
  !folder || isAbsolute(localPath(path)) || /^~(?=[\\/]|$)/.test(path) ? path : `${folder}/${path}`

function diffRef({ path, oldText, newText }: ToolDiff, place: (path: string) => string): ToolRef {
  const file_path = place(path)
  return oldText == null
    ? { name: 'create_file', args: { file_path, CodeContent: newText } }
    : { name: 'edit_file', args: { file_path, TargetContent: oldText, ReplacementContent: newText } }
}

export interface PermissionHost {
  readonly sessionId: string
  readonly turnId: string
  readonly cwd: string
  readonly roots: readonly string[]
  readonly toolNames: AgyProfile['toolNames']
  readonly signal: AbortSignal
  readonly review?: ReadFence | undefined
  readonly looksFreely?: boolean | undefined
  mode(): PermissionMode
  requestPermission: StartTurnParams['requestPermission']
  commandApproved(toolCallId: string): void
  known(toolCallId: string): AcpPayload | undefined
  itemIdOf(toolCallId: string): string | undefined
  denied(call: { toolCallId: string } & ToolCallFields): void
  runEarly(tool: ToolRef, signal: AbortSignal): Promise<string | AppToolReply> | undefined
}

export class AcpPermissions {
  public constructor(private readonly host: PermissionHost) {}

  public async answer(req: PermissionRequest, signal: AbortSignal): Promise<PermissionOutcome> {
    const stop = AbortSignal.any([signal, this.host.signal])
    if (stop.aborted) return CANCELLED
    const payload = payloadOf(this.host.known(req.toolCall.toolCallId), req.toolCall)
    const p = this.paramsOf(payload)
    const early = this.host.runEarly(p.tool, stop)
    if (early) {
      await early
      return stop.aborted ? CANCELLED : outcomeFor(req.options, 'allow')
    }
    const verdict = (this.host.review && reviewVerdict(this.host.review, payload, p.tool, this.host.looksFreely)) ?? await this.verdict(p, this.ctxOf(p), stop)
    if (stop.aborted || verdict === 'cancelled') return CANCELLED
    const outcome = outcomeFor(req.options, verdict)
    if (verdict === 'deny') this.host.denied(req.toolCall)
    else if (outcome.outcome === 'selected' && p.tool.name === 'run_command' && !p.tool.serverName) this.host.commandApproved(p.stepId)
    return outcome
  }

  private paramsOf(payload: AcpPayload): ToolDecideParams {
    const { sessionId, turnId, toolNames } = this.host
    return { sessionId, turnId, stepId: payload.toolCallId, tool: decideTool(payload, toolNames) }
  }

  private async verdict(p: ToolDecideParams, ctx: DecideCtx, signal: AbortSignal): Promise<Verdict> {
    const d = decide(p, ctx)
    if (d.kind === 'answer') return d.answer.allow ? 'allow' : 'deny'
    const outcome = await this.host.requestPermission({ ...d.request, signal })
    if (outcome.cancelled) return 'cancelled'
    return outcome.decision === 'allow' ? 'allow' : 'deny'
  }

  private ctxOf(p: ToolDecideParams): DecideCtx {
    const { host } = this
    return {
      mode: host.mode(),
      cwd: host.cwd,
      roots: host.roots,
      toolUseId: host.itemIdOf(p.stepId) ?? p.stepId
    }
  }
}
