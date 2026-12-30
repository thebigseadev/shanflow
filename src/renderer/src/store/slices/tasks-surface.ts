// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement, ToolWindowState } from '@shared/protocol'
import { tasksDocked, tasksOnScreen } from '../dock-visibility'
import { toolInWindow, windowHolds } from '../tool-scope'
import { keepOpen } from '../keep-open'
import { registerToolSlot } from '../tool-slot'
import type { State } from '../types'
import { trace } from '../../components/lib/trace'
import type { PlacementMode } from '../../components/lib/placement/mode'
import type { Slice } from './kit'

export { tasksDocked, tasksOnScreen }

const log = trace('store')
const api = window.api

export type TasksOverlay = 'popover' | 'float' | 'full'

export interface TasksSurfaceSlice {
  agentStack: string[]
  tasksAt: TasksOverlay | null

  setTasksAt(at: TasksOverlay | null): void
  focusBackgroundTasks(): void
  toggleTasksFacet(): void
  openAgent(taskId: string): void
  drillAgent(taskId: string): void
  showAgentStack(stack: string[]): void
  popAgentTo(level: number): void
  closeAgent(): void
  placeTasks(m: PlacementMode): void
  closeTasks(): void
}

function overlayTasks(s: State, at: TasksOverlay): void {
  if (tasksDocked(s)) s.toggleDockCollapsed()
  s.showSide()
  s.setTasksAt(at)
}

function showTasksAt(s: State, at: InAppPlacement): void {
  if (at !== 'dock') return overlayTasks(s, at)
  s.setTasksAt(null)
  s.revealFacet('tasks')
}

function hideTasks(s: State): void {
  s.setTasksAt(null)
  if (tasksDocked(s)) s.toggleDockCollapsed()
}

registerToolSlot('tasks', { show: showTasksAt, hide: hideTasks })

export function seedTasksWindow(s: State, w: ToolWindowState): void {
  const sessionId = w.scope.sessionId
  const stack = windowHolds(s, w) && tasksOnScreen(s) ? s.agentStack : []
  const seed = { tasks: s.tasks[sessionId] ?? {}, plans: s.workflowPlans[sessionId] ?? {}, stack, back: s.placements.tasks }
  void api.seedTasksWindow(sessionId, seed).catch(() => {})
}

export const createTasksSurfaceSlice: Slice<TasksSurfaceSlice> = (set, get, store) => {
  keepOpen(store, (s) => s.activeId, { agentStack: [] }, ({ agentStack }) => ({ agentStack }))
  const summon = (): void => {
    const s = get()
    if (!tasksOnScreen(s)) s.summonTool('tasks')
    else s.showSide()
  }
  return {
    agentStack: [],
    tasksAt: null,

    setTasksAt: (tasksAt) => {
      if (get().tasksAt !== tasksAt) set({ tasksAt })
    },
    focusBackgroundTasks: () => {
      if (get().pressHeldTool('tasks')) return
      log('tasks.focus')
      summon()
      set({ agentStack: [] })
    },

    toggleTasksFacet: () => {
      const s = get()
      const onTasks = tasksOnScreen({ ...s, sideHidden: false })
      if (onTasks && s.sideHidden) return s.showSide()
      log('tasks.toggle', { action: onTasks ? 'close' : 'open' })
      if (onTasks) s.dismissTool('tasks')
      else s.summonTool('tasks')
    },

    openAgent: (taskId) => {
      const s = get()
      if (s.activeId && toolInWindow(s, 'tasks')) {
        log('tasks.openInWindow', { taskId })
        void api.openTaskInWindow(s.activeId, taskId)
        return
      }
      summon()
      set({ agentStack: [taskId] })
    },
    drillAgent: (taskId) => set((s) => ({ agentStack: [...s.agentStack, taskId] })),
    showAgentStack: (agentStack) => set({ agentStack }),
    popAgentTo: (level) => set((s) => ({ agentStack: level < 0 ? [] : s.agentStack.slice(0, level + 1) })),
    closeAgent: () => set({ agentStack: [] }),

    placeTasks: (m) => {
      log('tasks.place', { to: m })
      if (m === 'window') return void get().placeToolWindow('tasks')
      if (m === 'popover') overlayTasks(get(), 'popover')
      else if (m === 'float' || m === 'dock' || m === 'full') get().summonTool('tasks', m)
    },
    closeTasks: () => {
      log('tasks.close')
      get().dismissTool('tasks')
    }
  }
}
