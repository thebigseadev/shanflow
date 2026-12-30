// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useContext } from 'react'
import { useListToggle } from '../lib/placement/ListToggle'
import { useListStop } from '../lib/placement/ListStop'
import { toolListWidth } from '../lib/placement/widths'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import { CloseReachContext } from '../lib/placement/closeReach'
import { PlacementSwitcher } from '../lib/placement/PlacementSwitcher'
import { TASKS_MODES } from './tasks-modes'
import { stopTasksWith } from '../../tasks/stop-tasks'
import { rosterItems } from '../../tasks/roster-view'
import { TasksRoster } from './TasksRoster'
import { useT } from '../../i18n'
import { useSubAgentRuns } from './useSubAgentRuns'

export function TasksHeadControls() {
  const t = useT()
  const placement = useStore((s) => s.tasksAt ?? 'dock')
  const place = useStore((s) => s.placeTasks)
  const close = useStore((s) => s.closeTasks)
  const reach = useContext(CloseReachContext)(placement)
  return (
    <>
      <PlacementSwitcher
        placement={placement}
        allowedModes={TASKS_MODES}
        onPlacement={place}
        label={t('schedules.bg.placement')}
      />
      <button className="x-btn" onClick={close} aria-label={t('common.close')} data-tip={t('common.close')} data-tip-more={reach}>
        ✕
      </button>
    </>
  )
}

export function useTasksSlide(currentId: string | undefined, beside = false): { toggle: React.ReactNode; slide: React.ReactNode; cover: boolean } {
  const stop = useListStop()
  return useListToggle({
    itemKey: currentId,
    beside,
    onColumn: stop?.wide ? stop.toggle : undefined,
    list: { items: '.bt-row', current: '.bt-row[aria-current]', width: toolListWidth('tasks'), body: () => (
      <div className="bt-frame">
        <BgTasksList bare currentId={currentId} />
      </div>
    ) },
  })
}

export function BgTasksList({ bare = false, currentId }: { bare?: boolean; currentId?: string | undefined }) {
  const t = useT()
  const activeId = useStore((s) => s.activeId)
  const items = useStore(useShallow((s) => rosterItems(s.activeId ? s.threads[s.activeId] : undefined)))
  const runs = useSubAgentRuns(activeId) ?? {}
  const tasks = useStore((s) => (activeId ? s.tasks[activeId] : undefined))
  const plans = useStore((s) => (activeId ? s.workflowPlans[activeId] : undefined))
  const localRunning = useStore((s) => turnRunning(s, activeId))
  const openAgent = useStore((s) => s.openAgent)
  const stopTask = useStore((s) => s.stopTask)
  const stop = useListStop()
  const beside = !bare && !!stop?.beside
  const lt = useTasksSlide(currentId, true)
  return (
    <TasksRoster
      data={{ items, runs, tasks, plans, localRunning }}
      onOpen={openAgent}
      onStopAll={stopTasksWith((...args) => stopTask(activeId!, ...args))}
      currentId={currentId}
      head={
        !bare && (
        <div className="bt-list-head">
          {beside && lt.toggle}
          <span className="bt-head-txt">
            <b>{t('schedules.bg.title')}</b>
          </span>
          {!beside && <TasksHeadControls />}
        </div>
        )
      }
    />
  )
}
