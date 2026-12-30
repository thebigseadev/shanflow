// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import { useStore } from '../../store'
import { escYields } from '../../store/surface-ladder'
import { toolInWindow } from '../../store/tool-scope'
import { useFloatClickAway } from '../lib/placement/floatClickAway'
import { useStillFrame } from '../lib/placement/panelStill'
import { ToolEdge } from '../lib/placement/ToolEdge'
import { usePopoverCard } from '../lib/placement/popoverCard'
import { usePopoverMotion } from '../lib/placement/popoverMotion'
import { floatWidth } from '../lib/placement/widths'
import { BgTasksSurface } from './BgTasksSurface'
import { TASKS_OPENING } from './tasks-modes'
import { useT } from '../../i18n'

const FLOAT_WIDTH = floatWidth('tasks', TASKS_OPENING)

export function TasksOverlay() {
  const t = useT()
  const ref = useRef<HTMLElement>(null)
  const at = useStore((s) => s.tasksAt)
  const close = useStore((s) => s.closeTasks)
  const held = useStore((s) => toolInWindow(s, 'tasks'))
  useFloatClickAway(at === 'float' && !held, close)
  useStillFrame(ref, at)
  usePopoverCard(ref, at === 'popover' && !held, {
    yields: () => escYields(useStore.getState(), 'popover') || !!ref.current!.querySelector('.stop-pop'),
    run: (inside) => (inside && useStore.getState().agentStack.length > 1 ? false : close())
  })
  const motion = usePopoverMotion(ref, t('schedules.bg.title'), at === 'popover' ? { draggable: true, resizable: true } : {}, '.bt-list-head, .bt-head')
  useEffect(() => {
    if (held) useStore.getState().dismissTool('tasks')
  }, [held])
  if (held || !at) return null
  if (at === 'full')
    return (
      <section className="ladder-dock full bt-full" data-region="panel" aria-label={t('schedules.bg.title')}>
        <BgTasksSurface />
      </section>
    )
  if (at === 'popover')
    return (
      <aside ref={ref} className="ladder-popover stays bt-popover" data-region="panel" tabIndex={-1} role="dialog" aria-label={t('schedules.bg.title')} {...motion.props}>
        <BgTasksSurface />
        {motion.grips}
      </aside>
    )
  return (
    <aside ref={ref} className="ladder-float bt-float" role="dialog" aria-label={t('schedules.bg.title')} style={{ width: FLOAT_WIDTH }}>
      <ToolEdge className="float-edge" tool="tasks" slot="float" pane={() => ref.current} />
      <BgTasksSurface />
    </aside>
  )
}
