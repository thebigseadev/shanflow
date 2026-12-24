// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FileChange } from './changes'
import type { CodeReviewCall } from './code-review'
import type { BaseEvent } from './domain'
import type { NextStep } from './next-step'

export type ActionKind =
  | 'read'
  | 'edit'
  | 'write'
  | 'bash'
  | 'search'
  | 'web'
  | 'task'
  | 'skill'
  | 'message'
  | 'other'

export type ActionStatus = 'running' | 'done' | 'error'

export interface ActionCard {
  seat?: 'own' | 'plumbing' | 'image'
  id: string
  kind: ActionKind
  name: string
  tool?: string
  subtitle: string
  detail?: string
  recipient?: string
  headline?: string
  destructive: boolean
  egress?: boolean
  status: ActionStatus
  resultLabel?: string
  images?: string[]
  imageKeys?: string[]
  parentId?: string
  agentType?: string
  prompt?: string
  background?: true
  browserProfile?: string
  nextStep?: NextStep | undefined
  codeReview?: CodeReviewCall | undefined
}

export type DiffLineType = 'add' | 'del' | 'ctx' | 'hunk'

export interface DiffLine {
  type: DiffLineType
  oldNo?: number
  newNo?: number
  text: string
}

export type ActionEvent =
  | (BaseEvent & { type: 'action.started'; action: ActionCard })
  | (BaseEvent & { type: 'action.updated'; actionId: string; status: ActionStatus; resultLabel?: string; images?: string[]; imageKeys?: string[] })
  | (BaseEvent & { type: 'action.dropped'; actionId: string })
  | (BaseEvent & { type: 'output.delta'; actionId: string; chunk: string; replace?: true; clipped?: true })
  | (BaseEvent & { type: 'diff.ready'; actionId: string; change: FileChange })
  | (BaseEvent & { type: 'action.progress'; actionId: string; elapsedS: number; parentId?: string })
  | (BaseEvent & { type: 'action.summary'; summary: string; actionIds: string[] })
