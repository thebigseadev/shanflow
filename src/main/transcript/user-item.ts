// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'node:path'
import { parseAttachedFilesMarker, pastedPaths, unnamedFiles } from '@shared/attachments'
import { splitSentText } from '@shared/page-notes'
import type { HistoryItem, QuestionAnswer } from '@shared/protocol'
import { parseInjectPrompt, peerFrom } from './inject-frame'
import { isApprovalPrompt } from './approval-frame'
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
  const own = split?.text ?? text
  if (isApprovalPrompt(own)) return report
  return [...report, { ...userItem(own, images, o.at, o.anchor), id: o.id, ...(o.answer ? { answer: o.answer } : {}) }]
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
      from: peerFrom(peer),
      ...(peer.title ? { title: peer.title } : {}),
      ...(peer.needsResponse !== undefined ? { needsResponse: peer.needsResponse } : {}),
      ...(peer.delivery ? { delivery: peer.delivery } : {}),
      ...(peer.board ? { board: peer.board } : {})
    }
  }
  return { ...base, ...decodeOwnText(text) }
}

export function decodeOwnText(text: string) {
  const { paths, strippedText } = parseAttachedFilesMarker(text)
  const files = paths.map((path) => ({ name: basename(path), path }))
  const attachedFiles = unnamedFiles(strippedText, files.map((f) => f.name))
  const pasted = pastedPaths(strippedText, files)
  const typed = splitSentText(typedForm(paths.length ? strippedText : text))
  return { ...typed, ...(attachedFiles.length ? { attachedFiles } : {}), ...(pasted ? { pastedPaths: pasted } : {}) }
}
