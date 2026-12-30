// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isApprovalPrompt } from './approval-frame'
import { isLateAnswer } from './late-answer-frame'
import { decodeOwnText } from './user-item'
import type { BoardReviewNote, MessageProvenance, SentPageNote, TerminalOutputPart, UserNest, WakeTask } from '@shared/protocol'
import { extractText } from '../tool-format'
import { imageDataUrls } from './image-blocks'
import { isTaskNotification, wakeTasksFromText } from './wake'
import type { FrameContentBlock, FrameMessage, FrameOrigin, TranscriptFrame } from '../history/transcript-frame'
import { parseInjectPrompt } from './inject-frame'
import { parseNestPrompt, splitAttachedReport } from './nest-frame'
import { parseCarryFrame, type CarryFrame } from './carry-frame'
import { isCompactSummary } from './compact-note-frame'

const IMG_REF_RE = /\[Image:\s*source:\s*[^\]]+?\s*\]/g

const TOOL_DENIAL_INTERRUPT_TEXT = '[Request interrupted by user for tool use]'

const INTERRUPT_RE = /^\[Request interrupted by user(?: for tool use)?\]$/

export const isInterruptNotice = (text: string): boolean => INTERRUPT_RE.test(text.trim())

const WORKFLOW_TASK_TAG = '[Workflow harness — computed task]'

const LOCAL_COMMAND_RE = /^<(?:command-name|local-command-caveat)>/

const MACHINE_TAG_RE = new RegExp(
  `^<(?:${[
    'system[-_]reminder', 'command-[a-z-]+', 'skill-format', 'bash-[a-z-]+', 'local-command-[a-z]+', 'fork(?:ed)?-[a-z-]+',
    'task-notification', 'teammate-message', 'cross-session-message', 'agent-message', 'coordinator-relay', 'slack-[a-z-]+',
    'remote-review[a-z-]*', 'queued-remote-notifications', '(?:message|staged)-files-[a-z-]+', 'artifact-[a-z-]+',
    'user-prompt-submit-hook', 'post-tool-use-hook', 'user-memory-input', 'ide_[a-z_]+', 'mcp-[a-z-]+', 'new-diagnostics',
    'channel', 'wake', 'pasted_content', 'fetched-web-content', 'untrusted-[a-z-]+', 'voice-call-talk', 'browser_instruction',
    'team_process', 'role_(?:charter|ownership)'
  ].join('|')})(?=[\\s>])`
)

const isMachineTag = (text: string): boolean => MACHINE_TAG_RE.test(text.trimStart())

export type UserFrameKind =
  | 'prompt'
  | 'approval'
  | 'compact-summary'
  | 'interrupt'
  | 'tool-denial'
  | 'meta'
  | 'wake'
  | 'carried'
  | 'local-command'
  | 'silent'

export interface ClassifiedUserFrame {
  kind: UserFrameKind
  text: string
  attachedFiles: string[]
  pastedPaths?: Record<string, string>
  terminalOutput?: TerminalOutputPart[]
  pageNotes?: SentPageNote[]
  images: string[]
  onlyImages: boolean
  toolResults: FrameContentBlock[]
  from?: MessageProvenance
  title?: string
  needsResponse?: boolean
  nest?: UserNest
  board?: BoardReviewNote
  framed?: ClassifiedUserFrame[]
  carried?: ClassifiedUserFrame
  wake?: WakeTask[]
  handedBack?: string
  carry?: CarryFrame
  lateAnswers?: string[]
}

const classified = (kind: UserFrameKind, over: Partial<ClassifiedUserFrame> = {}): ClassifiedUserFrame => ({
  kind,
  text: '',
  attachedFiles: [],
  images: [],
  onlyImages: false,
  toolResults: [],
  ...over
})

export function classifyQueuedCommandFrame(frame: TranscriptFrame): ClassifiedUserFrame | null {
  if (frame.type !== 'attachment') return null
  const att = frame.attachment
  if (att?.type !== 'queued_command') return null
  if (isTaskNotification(extractText(att.prompt))) return null
  const peer = peerPrompt(att.origin, att.prompt)
  if (peer) return peer
  if (!Array.isArray(att.prompt)) return null
  const steer = classifyBlocks(att.prompt, frame)
  return steer.kind === 'prompt' || steer.lateAnswers ? steer : null
}

export function classifyUserFrame(frame: TranscriptFrame): ClassifiedUserFrame | null {
  if (frame.type !== 'user') return null
  if (isCompactSummary(frame))
    return classified('compact-summary', { text: extractText(frame.message?.content) })
  const content = frame.message?.content
  if (frame.origin?.kind === 'task-notification' || onlyNotifications(content))
    return classified('wake', { wake: wakeTasksFromText(extractText(content)) })
  const carry = parseCarryFrame(leadText(content))
  if (carry) return classified('carried', { carry })
  if (frame.origin?.handback === true) return classified('wake', { handedBack: String(frame.origin.senderTaskId) })
  const peer = peerPrompt(frame.origin, content)
  if (peer) return peer
  if (typeof content === 'string') return classifyString(content, frame)
  if (Array.isArray(content)) return classifyBlocks(content, frame)
  return classified('silent')
}

function peerPrompt(origin: FrameOrigin | undefined, content: FrameMessage['content']): ClassifiedUserFrame | null {
  if (origin?.kind === 'peer' && origin.senderTaskId === undefined) {
    const { name, body } = origin
    return typeof name === 'string' && typeof body === 'string' && body.trim()
      ? classified('prompt', { text: body.trim(), from: { title: name, project: '' } })
      : null
  }
  const app = appPrompt(leadText(content))
  return app && { ...app, images: Array.isArray(content) ? imageDataUrls(content) : [] }
}

function appPrompt(text: string): ClassifiedUserFrame | null {
  const { own, ...carried } = ownText(text)
  const nested = parseNestPrompt(own)
  if (nested) return classified('prompt', { ...nested, ...carried })
  const frame = parseInjectPrompt(text)
  if (!frame) return null
  return classified('prompt', {
    text: frame.text,
    from: { title: frame.name, project: frame.project ?? '' },
    ...(frame.title ? { title: frame.title } : {}),
    ...(frame.needsResponse !== undefined ? { needsResponse: frame.needsResponse } : {}),
    ...(frame.delivery ? { delivery: frame.delivery } : {}),
    ...(frame.board ? { board: frame.board } : {})
  })
}

function onlyNotifications(content: FrameMessage['content']): boolean {
  if (typeof content === 'string') return isTaskNotification(content)
  const blocks = content ?? []
  return blocks.length > 0 && blocks.every((b) => b?.type === 'text' && typeof b.text === 'string' && isTaskNotification(b.text))
}

function leadText(content: FrameMessage['content']): string {
  if (typeof content === 'string') return content
  const lead = content?.find((b) => b?.type === 'text' && typeof b.text === 'string' && !isMachineTag(b.text))
  return lead?.text ?? ''
}

function workflowTask(text: string): string | undefined {
  const eol = text.indexOf('\n')
  if (!text.startsWith(WORKFLOW_TASK_TAG) || eol < 0) return undefined
  return text.slice(eol + 1).replace(/^ {2}/gm, '').trim() || undefined
}

function classifyString(content: string, frame: TranscriptFrame): ClassifiedUserFrame {
  const text = content.trim()
  if (isInterruptNotice(text)) return classified('interrupt', { text })
  const task = workflowTask(text)
  if (task) return classified('prompt', { text: task })
  if (LOCAL_COMMAND_RE.test(text)) return classified('local-command')
  if (!text || frame.isMeta || isMachineTag(text)) return classified('silent')
  const { own, ...carried } = ownText(text)
  return sentByApp(own, carried) ?? classified('prompt', { ...decodeOwnText(own), ...carried })
}

function sentByApp(own: string, over: Partial<ClassifiedUserFrame>): ClassifiedUserFrame | undefined {
  if (isLateAnswer(own)) return classified('approval', { ...over, lateAnswers: [...(over.lateAnswers ?? []), own] })
  return isApprovalPrompt(own) ? classified('approval', over) : undefined
}

function ownText(entry: string): { own: string; carried?: ClassifiedUserFrame } {
  const split = splitAttachedReport(entry)
  return split ? { own: split.text, carried: classified('prompt', split.report) } : { own: entry }
}

function sortText(t: string, texts: string[], framed: ClassifiedUserFrame[]): void {
  const app = texts.length ? appPrompt(t) : null
  if (app) framed.push(app)
  else if (t && !isMachineTag(t)) texts.push(t)
}

function sortBlocks(content: FrameContentBlock[]) {
  const toolResults: FrameContentBlock[] = []
  const texts: string[] = []
  const framed: ClassifiedUserFrame[] = []
  for (const block of content) {
    if (block?.type === 'tool_result') toolResults.push(block)
    if (block?.type === 'text' && typeof block.text === 'string') sortText(block.text.trim(), texts, framed)
  }
  return { toolResults, texts, images: imageDataUrls(content), framed }
}

function classifyBlocks(content: FrameContentBlock[], frame: TranscriptFrame): ClassifiedUserFrame {
  const { toolResults, texts, images, framed } = sortBlocks(content)
  if (!texts.length && !images.length) return classified('silent', { toolResults })
  const lateAnswers = texts.filter((t) => isLateAnswer(t) && !splitAttachedReport(t))
  const typed = texts.filter((t) => !isApprovalPrompt(t) && !lateAnswers.includes(t))
  const merged = { ...(framed.length ? { framed } : {}), ...(lateAnswers.length ? { lateAnswers } : {}) }
  if (!typed.length && !images.length) return classified('approval', { toolResults, ...merged })
  const entry = typed.join('\n')
  const onlyImages = !!entry && entry.replace(IMG_REF_RE, '').trim() === ''
  if (entry === TOOL_DENIAL_INTERRUPT_TEXT) return classified('tool-denial', { toolResults })
  if (isInterruptNotice(entry)) return classified('interrupt', { text: entry, toolResults })
  if (frame.isMeta && !onlyImages) return classified('meta', { toolResults })
  const { own, ...carried } = ownText(entry)
  return (
    sentByApp(own, { toolResults, ...merged, ...carried }) ??
    classified('prompt', { ...decodeOwnText(own), images, onlyImages, toolResults, ...merged, ...carried })
  )
}
