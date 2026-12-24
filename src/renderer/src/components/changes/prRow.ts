// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BranchChanges, OpenRequest, VcsState } from '@shared/protocol'
import type { T } from '../../i18n'
import { requestLabel } from '../requests/requestLabel'
import { commitActionReasons, prHost } from '../review/reviewLogic'

export interface PrRow {
  name: string
  off: boolean
  reason: string | null
  pushes: boolean
  link?: OpenRequest
}

export interface PrRowFacts {
  dirty: boolean
  turnRunning: boolean
  vcs: VcsState | null
  facts: BranchChanges | null
  open: { request: OpenRequest | null; asking: boolean }
}

function existingRow(request: OpenRequest, dirty: boolean, vcs: VcsState, t: T): PrRow {
  const label = requestLabel(request, t)
  if (dirty) return { name: t('review.commit.button.tip'), off: false, reason: label, pushes: false }
  if (vcs.unpushed.length) return { name: t('review.push.button'), off: false, reason: null, pushes: true }
  return { name: label, off: false, reason: null, pushes: false, link: request }
}

export function prRow({ dirty, turnRunning, vcs, facts, open }: PrRowFacts, t: T): PrRow {
  if (open.request && vcs) return existingRow(open.request, dirty, vcs, t)
  const host = prHost(vcs?.gitlab)
  const reason =
    vcs &&
    commitActionReasons({
      turnRunning: turnRunning && !dirty,
      noneSelected: false,
      emptyMessage: false,
      hasRemote: vcs.remote,
      gh: vcs.gh,
      gitlab: vcs.gitlab,
      branch: vcs.branch,
      unpushedCount: 0
    }, t).pr
  const commitPr = t('review.integrate.commitPr', host)
  if (dirty) return { name: reason ? t('review.commit.button.tip') : commitPr, off: false, reason, pushes: true }
  const noneAhead = !!vcs?.head && !!facts?.mergeBase?.startsWith(vcs.head)
  if (noneAhead) return { name: commitPr, off: true, reason: t('review.commitDock.nothing'), pushes: false }
  const pushes = !!vcs?.unpushed.length
  const known = vcs != null && facts != null && (pushes || !open.asking)
  return { name: t('review.integrate.openPr', host), off: !known || reason != null, reason, pushes }
}
