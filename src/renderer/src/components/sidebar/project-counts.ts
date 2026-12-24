// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId } from '@shared/protocol'
import type { State } from '../../store/types'
import { listedInPinned } from '../../store/pins'
import { shownStatuses } from '../../store/session-status'
import { waitsOnYou } from '../lib/presence'

type CountInput = Pick<State, 'sessions' | 'statuses'>
type CountState = Pick<State, 'sessions' | 'statuses' | 'presenceLit' | 'runMeta' | 'runPhase'>

let last: { input: CountInput; byProject: Map<ProjectId, number> } | undefined

function countsByProject(s: CountState): Map<ProjectId, number> {
  const input = { sessions: s.sessions, statuses: shownStatuses(s) }
  if (last && last.input.sessions === input.sessions && last.input.statuses === input.statuses) return last.byProject
  const byProject = new Map<ProjectId, number>()
  const inPins = listedInPinned(input.sessions)
  for (const x of input.sessions) {
    if (inPins.has(x.id)) continue
    const n = byProject.get(x.projectId) ?? 0
    byProject.set(x.projectId, n + (waitsOnYou(input.statuses[x.id] ?? x.status) ? 1 : 0))
  }
  last = { input, byProject }
  return byProject
}

export const needsYouCount = (s: CountState, projectId: ProjectId): number => countsByProject(s).get(projectId) ?? 0
