// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  OpenRequest,
  PrDraft,
  PrParticipant,
  PushFixRequest,
  PushFixResult,
  PushResult,
  VcsState
} from '@shared/protocol'

export type PushOutcome = Exclude<PushResult, { kind: 'refused' }>
export type PushFixOutcome = Exclude<PushFixResult, { kind: 'refused' }>

export interface VcsService {
  probe(cwd: string): Promise<VcsState>
  commit(cwd: string, paths: string[], message: string): Promise<void>
  track(cwd: string, paths: string[]): Promise<void>
  ignore(cwd: string, paths: string[]): Promise<void>
  push(cwd: string): Promise<PushOutcome>
  runPushFix(cwd: string, req: PushFixRequest): Promise<PushFixOutcome>
  createPr(cwd: string, draft: PrDraft): Promise<string>
  openRequest(cwd: string, branch: string): Promise<OpenRequest | null>
  listPrParticipants(cwd: string): Promise<PrParticipant[]>
  draftContext(cwd: string, paths: string[]): Promise<{ diff: string; recentSubjects: string[] }>
  prDraftContext(cwd: string, base?: string): Promise<{ diff: string; recentSubjects: string[] }>
}
