// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { ToolScope } from '@shared/protocol'
import { WindowOf } from '../../components/lib/placement/WindowOf'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { useToolPush } from '../toolPush'
import { pressed } from '../toolKeys'
import { applyTerminalPush, useTerminalWindow } from './terminalWindowState'
import { TerminalWindowList } from './TerminalWindowList'
import { TerminalWindowDetail } from './TerminalWindowDetail'
import { SplitLayout, useLocalListSplit } from '../../components/lib/placement/ListLayout'
import { useListToggle } from '../../components/lib/placement/ListToggle'
import './terminal-window.css'
import { useT } from '../../i18n'

export function TerminalWindowApp({ scope }: { scope: ToolScope | null }): React.JSX.Element {
  const t = useT()
  useToolPush(applyTerminalPush)
  const sel = useTerminalWindow((s) => s.sel)
  const { stop, probe } = useLocalListSplit('terminal', true)
  const lt = useListToggle({
    itemKey: sel?.id,
    beside: stop.beside,
    onColumn: stop.wide ? stop.toggle : undefined,
    list: {
      items: '.term-row, .srun-row',
      current: '[aria-current]',
      width: stop.list,
      body: () => <TerminalWindowList />,
      afterPick: () => (document.querySelector<HTMLElement>('.lt-main .xterm-helper-textarea') ?? document.querySelector<HTMLElement>('[data-list-toggle]'))?.focus()
    },
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!pressed('rail.terminal', e)) return
      e.preventDefault()
      void window.api.pressToolWindow('terminal')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <ToolWindowFrame
      tool="terminal"
      scope={scope}
      offered={['float', 'dock', 'full']}
      lead={sel ? lt.toggle : null}
      title={
        <>
          {t('files.terminal.title')}
          <WindowOf />
        </>
      }
    >
      <div className="tw-term">
        <SplitLayout stop={stop} list={<TerminalWindowList />} item={sel ? <TerminalWindowDetail /> : null} />
        {lt.slide}
        {probe}
      </div>
    </ToolWindowFrame>
  )
}
