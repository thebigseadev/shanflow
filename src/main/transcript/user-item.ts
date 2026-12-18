// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'node:path'
import { parseAttachedFilesMarker, unnamedFiles } from '@shared/attachments'
import { stripPageNotes } from '@shared/page-notes'
import { splitTerminalOutput } from '@shared/terminal-output'
import { stripConversationRefs } from '@shared/conversation-ref'
import type { HistoryItem, QuestionAnswer } from '@shared/protocol'
import { parseInjectPrompt } from './inject-frame'
import { reportItemId } from './item-ids'
import { parseNestPrompt, splitAttachedReport } from './nest-frame'
import { typedForm } from './send-frame'

export type UserHistoryItem = Extract<HistoryItem, { kind: 'user' }>

export interface PromptRowOpts {
  id: string
  at: { at?: number }
  anchor?: string | undefined
  answer?: QuestionAnswer | undefined
}

export function promptItems(text: string, images: readonly string[], o: PromptRowOpts): UserHistoryItem[] {
  const split = splitAttachedReport(text)
  const report: UserHistoryItem[] = split ? [{ kind: 'user', id: reportItemId(o.id), ...split.report, ...o.at }] : []
  return [...report, { ...userItem(split?.text ?? text, images, o.at, o.anchor), id: o.id, ...(o.answer ? { answer: o.answer } : {}) }]
}

export function userItem(text: string, images: readonly string[], at: { at?: number }, anchor: string | undefined): UserHistoryItem {
  const base: UserHistoryItem = {
    kind: 'user',
    text,
    ...(images.length ? { images: [...images] } : {}),
    ...at,
    ...(anchor !== undefined ? { checkpointUuid: anchor } : {})
  }
  const nested = parseNestPrompt(text)
  if (nested) return { ...base, ...nested }
  const peer = parseInjectPrompt(text)
  if (peer) {
    return {
      ...base,
      text: peer.text,
      from: { title: peer.name, project: peer.project ?? '' },
      ...(peer.title ? { title: peer.title } : {}),
      ...(peer.needsResponse !== undefined ? { needsResponse: peer.needsResponse } : {})
    }
  }
  const { paths, strippedText } = parseAttachedFilesMarker(text)
  const attachedFiles = unnamedFiles(strippedText, paths.map((p) => basename(p)))
  const typed = splitTerminalOutput(stripConversationRefs(stripPageNotes(typedForm(paths.length ? strippedText : text))))
  return { ...base, ...typed, ...(attachedFiles.length ? { attachedFiles } : {}) }
}
