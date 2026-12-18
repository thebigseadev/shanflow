// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'path'
import { parseAttachedFilesMarker, unnamedFiles } from '@shared/attachments'
import { stripPageNotes } from '@shared/page-notes'
import { splitTerminalOutput } from '@shared/terminal-output'
import { stripConversationRefs } from '@shared/conversation-ref'
import type { MessageProvenance, TerminalOutputPart, UserNest, WakeTask } from '@shared/protocol'
import { extractText } from '../tool-format'
import { imageDataUrl } from './image-blocks'
import { isTaskNotification, wakeTasksFromText } from './wake'
import type { FrameContentBlock, FrameMessage, FrameOrigin, TranscriptFrame } from '../history/transcript-frame'
import { parseInjectPrompt } from './inject-frame'
import { parseNestPrompt, splitAttachedReport } from './nest-frame'
import { parseCarryFrame, type CarryFrame } from './carry-frame'
import { typedForm } from './send-frame'

const IMG_REF_RE = /\[Image:\s*source:\s*[^\]]+?\s*\]/g

const TOOL_DENIAL_INTERRUPT_TEXT = '[Request interrupted by user for tool use]'

const INTERRUPT_RE = /^\[Request interrupted by user(?: for tool use)?\]$/

export const isInterruptNotice = (text: string): boolean => INTERRUPT_RE.test(text.trim())

export const COMPACT_CONTINUATION_PREFIX = 'This session is being continued from a previous conversation'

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
  namedPaths?: string[]
  terminalOutput?: TerminalOutputPart[]
  images: string[]
  onlyImages: boolean
  toolResults: FrameContentBlock[]
  from?: MessageProvenance
  title?: string
  needsResponse?: boolean
  nest?: UserNest
  framed?: ClassifiedUserFrame[]
  carried?: ClassifiedUserFrame
  wake?: WakeTask[]
  carry?: CarryFrame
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
  return steer.kind === 'prompt' ? steer : null
}

export function classifyUserFrame(frame: TranscriptFrame): ClassifiedUserFrame | null {
  if (frame.type !== 'user') return null
  if (frame.isCompactSummary)
    return classified('compact-summary', { text: extractText(frame.message?.content) })
  const content = frame.message?.content
  if (frame.origin?.kind === 'task-notification' || onlyNotifications(content))
    return classified('wake', { wake: wakeTasksFromText(extractText(content)) })
  const carry = parseCarryFrame(leadText(content))
  if (carry) return classified('carried', { carry })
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
  return appPrompt(leadText(content))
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
    ...(frame.needsResponse !== undefined ? { needsResponse: frame.needsResponse } : {})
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
  return classified('prompt', { ...splitTerminalOutput(stripConversationRefs(stripPageNotes(typedForm(own)))), ...carried })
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

function classifyBlocks(content: FrameContentBlock[], frame: TranscriptFrame): ClassifiedUserFrame {
  const toolResults: FrameContentBlock[] = []
  const texts: string[] = []
  const images: string[] = []
  const framed: ClassifiedUserFrame[] = []
  for (const block of content) {
    if (block?.type === 'tool_result') {
      toolResults.push(block)
    } else if (block?.type === 'text' && typeof block.text === 'string') {
      sortText(block.text.trim(), texts, framed)
    } else {
      const url = imageDataUrl(block)
      if (url) images.push(url)
    }
  }
  if (!texts.length && !images.length) return classified('silent', { toolResults })
  const entry = texts.join('\n')
  const onlyImages = !!entry && entry.replace(IMG_REF_RE, '').trim() === ''
  if (entry === TOOL_DENIAL_INTERRUPT_TEXT) return classified('tool-denial', { toolResults })
  if (isInterruptNotice(entry)) return classified('interrupt', { text: entry, toolResults })
  if (frame.isMeta && !onlyImages) return classified('meta', { toolResults })
  const { own, ...carried } = ownText(entry)
  const { paths, strippedText } = parseAttachedFilesMarker(own)
  return classified('prompt', {
    ...splitTerminalOutput(stripConversationRefs(stripPageNotes(typedForm(paths.length ? strippedText : own)))),
    attachedFiles: unnamedFiles(strippedText, paths.map((p) => basename(p))),
    namedPaths: paths.filter((p) => strippedText.includes(`[${basename(p)}]`)),
    images,
    onlyImages,
    toolResults,
    ...(framed.length ? { framed } : {}),
    ...carried
  })
}
