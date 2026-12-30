// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useListToggle } from '../../components/lib/placement/ListToggle'
import { SplitLayout, useLocalListSplit, type ListStop } from '../../components/lib/placement/ListLayout'
import { useEffect, useRef, type Dispatch, type ReactNode } from 'react'
import type { ToolScope } from '@shared/protocol'
import { WindowOf } from '../../components/lib/placement/WindowOf'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { useEffortLevel } from '../../components/agents/useEffortLevel'
import { effortTarget, taskLive, type TaskSessionData } from '../../tasks/task-view'
import { TaskDetailView, type TaskDetailActs } from '../../components/agents/TaskDetailView'
import { TasksRoster } from '../../components/agents/TasksRoster'
import { stopTasksWith } from '../../tasks/stop-tasks'
import { rosterItems } from '../../tasks/roster-view'
import { pressed } from '../toolKeys'
import { openStack, type TasksWindowAction, type TasksWindowState } from './tasksWindowState'
import { useTasksWindow } from './useTasksWindow'
import { log, logFailedCall } from './windowLog'
import { WindowTranscript } from './WindowTranscript'
import { useT } from '../../i18n'

function windowActs(
  sessionId: string,
  stack: string[],
  dispatch: Dispatch<TasksWindowAction>
): TaskDetailActs {
  return {
    onDrill: (taskId) => dispatch({ kind: 'drill', taskId }),
    onBack: stack.length > 1 ? () => dispatch({ kind: 'back' }) : undefined,
    onRedirect: (task) => void window.api.toMainWindow({ kind: 'redirect', sessionId, taskId: task.taskId }),
    onStop: stopTasksWith(async (...args) => {
      const [taskId] = args
      log('window.stopTask', { taskId })
      const left = await window.api.stopTask(sessionId, ...args).catch(logFailedCall('stopTask'))
      if (!left) dispatch({ kind: 'stopped', taskIds: [taskId], at: Date.now() })
      return left
    }),
    onOutputFile: (path) => void window.api.openFileViewer({ path }),
    readOutput: (taskId) => window.api.getTaskOutput(sessionId, taskId).catch(() => null)
  }
}

async function carryStack(s: TasksWindowState): Promise<void> {
  if (s.sessionId) await window.api.toMainWindow({ kind: 'tasks-open', sessionId: s.sessionId, stack: s.stack })
}

function useBringBackKey(state: TasksWindowState): void {
  const ref = useRef(state)
  ref.current = state
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!pressed('rail.tasks', e) || !ref.current.sessionId) return
      e.preventDefault()
      const { back } = ref.current
      void carryStack(ref.current).then(() => window.api.pressToolWindow('tasks', back))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function WindowRoster({ state, dispatch }: { state: TasksWindowState; dispatch: Dispatch<TasksWindowAction> }) {
  const sessionId = state.sessionId!
  return (
    <TasksRoster
      data={{ items: rosterItems(state.items), runs: state.runs, tasks: state.tasks, plans: state.plans, localRunning: state.localRunning }}
      onOpen={(taskId) => dispatch({ kind: 'open', sessionId, taskId })}
      onStopAll={windowActs(sessionId, state.stack, dispatch).onStop}
      currentId={openStack(state)[0]}
    />
  )
}

function TasksPanes({ state, dispatch, stop, slide }: { state: TasksWindowState; dispatch: Dispatch<TasksWindowAction>; stop: ListStop; slide: ReactNode }) {
  const sessionId = state.sessionId!
  const data: TaskSessionData = { thread: state.items, runs: state.runs, meta: state.meta, tasks: state.tasks }
  const stack = openStack(state)
  const target = effortTarget(taskLive(data, stack))
  const effort = useEffortLevel((sid, id) => window.api.getSubAgentEffort(sid, id), sessionId, target.id, target.version)
  const acts = windowActs(sessionId, stack, dispatch)
  return (
    <div className="bt-frame facet">
      <SplitLayout
        stop={stop}
        list={<WindowRoster state={state} dispatch={dispatch} />}
        item={
          stack.length > 0 ? (
            <TaskDetailView
              key={stack.join('/')}
              data={data}
              stack={stack}
              supportedModels={state.models}
              localRunning={state.localRunning}
              effort={effort}
              renderTranscript={(items) => <WindowTranscript items={items} />}
              acts={acts}
            />
          ) : null
        }
      />
      {slide}
    </div>
  )
}

export function TasksWindowApp({ scope }: { scope: ToolScope | null }): React.JSX.Element {
  const t = useT()
  const [state, dispatch] = useTasksWindow()
  useBringBackKey(state)
  const open = openStack(state)[0]
  const { stop, probe } = useLocalListSplit('tasks', open != null)
  const lt = useListToggle({
    itemKey: open,
    beside: stop.beside,
    onColumn: stop.wide ? stop.toggle : undefined,
    list: { items: '.bt-row', current: '.bt-row[aria-current]', width: stop.list, body: () => <WindowRoster state={state} dispatch={dispatch} /> },
  })
  const title = (
    <>
      {t('files.tasks.title')}
      <WindowOf />
    </>
  )
  return (
    <ToolWindowFrame
      tool="tasks"
      scope={scope}
      title={title}
      {...(open != null ? { lead: lt.toggle } : {})}
      offered={['float', 'dock', 'full']}
      beforeBack={() => carryStack(state)}
    >
      {state.sessionId && <TasksPanes state={state} dispatch={dispatch} stop={stop} slide={lt.slide} />}
      {probe}
    </ToolWindowFrame>
  )
}
