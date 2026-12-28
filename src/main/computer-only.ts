// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ApprovalKind, PermissionRequest } from '@shared/protocol'
import { needsConfirm } from './tool-danger'

const COMPUTER_ONLY_KINDS = new Set<ApprovalKind | undefined>(['permissions', 'computerEnable', 'computerApps', 'computerAccess', 'subAgent', 'browserUpload'])

export const answerOnComputer = (r: PermissionRequest): boolean => needsConfirm(r.danger) || COMPUTER_ONLY_KINDS.has(r.approvalKind)
