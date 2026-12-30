// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { create } from 'zustand'
import { asProjectId, type ProjectId, type Session } from '@shared/protocol'
import type { AppPush } from '../toolPush'
import { useSessionMap } from '../../components/session-map/map-store'

interface SessionMapWindowState {
  projectId: ProjectId | null
  projectName: string
  sessions: Session[]
}

export const useSessionMapWindow = create<SessionMapWindowState>(() => ({ projectId: null, projectName: '', sessions: [] }))

const set = useSessionMapWindow.setState
const get = useSessionMapWindow.getState

function readSessions(projectId: ProjectId): void {
  void window.api.listSessions().then((sessions) => get().projectId === projectId && set({ sessions }))
}

function bind(projectId: ProjectId): void {
  if (projectId === get().projectId) return
  set({ ...useSessionMapWindow.getInitialState(), projectId })
  void window.api.listProjects().then((projects) => {
    if (get().projectId === projectId) set({ projectName: projects.find((p) => p.id === projectId)?.name ?? '' })
  })
  readSessions(projectId)
}

export function rereadSessionsOnFocus(): () => void {
  const onFocus = (): void => {
    const { projectId } = get()
    if (projectId) readSessions(projectId)
  }
  window.addEventListener('focus', onFocus)
  return () => window.removeEventListener('focus', onFocus)
}

export function applySessionMapPush(push: AppPush): void {
  if (push.tool !== 'sessionMap') return
  if (push.kind === 'bound') return push.scope.kind === 'project' ? bind(asProjectId(push.scope.projectId)) : undefined
  const { projectId } = get()
  if (!projectId) return
  if (push.kind === 'open') return useSessionMap.getState().showTarget(projectId, push.target)
  readSessions(projectId)
  useSessionMap.getState().changed({ projectId, map: push.map, call: push.call })
}
