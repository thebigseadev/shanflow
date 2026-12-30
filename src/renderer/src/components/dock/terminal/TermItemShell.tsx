// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../../store'
import { escYields } from '../../../store/surface-ladder'
import { PlacementShell } from '../../lib/placement/PlacementShell'
import type { InWindowPlacement } from '../../lib/placement/mode'
import { useListOff } from '../../lib/placement/listOff'
import { ItemHead } from './ItemHead'
import { useTermListToggle } from './useTermListToggle'
import { focusComposer, TERMINAL_MODES } from './terminalTool'
import { useT } from '../../../i18n'

export interface TermItemShellProps {
  placement: InWindowPlacement
  wide: boolean
  aside?: ReactNode
  className: string
  itemKey: string
  name: ReactNode
  state: ReactNode
  buttons: ReactNode
  edits: ReactNode
  shell?: boolean
  asking?: boolean
  children: ReactNode
}

export function TermItemShell(p: TermItemShellProps): React.JSX.Element {
  const { placement, wide } = p
  const t = useT()
  const placeTerminal = useStore((s) => s.placeTerminal)
  const backToTermList = useStore((s) => s.backToTermList)
  const closeTerminalTool = useStore((s) => s.closeTerminalTool)
  const listOff = useListOff('terminal', placement)
  const mode = !wide ? 'narrow' : listOff ? 'hidden' : 'beside'
  const lt = useTermListToggle(placement, p.itemKey, mode)
  const title = lt.cover ? <span className="nm">{t('files.terminal.title')}</span> : <span className="ts-name">{p.name}</span>
  const lead = mode === 'beside' ? null : lt.toggle
  const way = wide ? wideHead(p, headTitle(lead, title, p.edits), listOff) : narrowHead(p, headTitle(lead, title, !lt.cover && p.edits), lt.cover)
  const popover = placement === 'popover'

  return (
    <PlacementShell
      overlayAbove={() => !!p.asking || escYields(useStore.getState(), placement)}
      className={`term-detail ${wide ? 'wide' : 'narrow'} ${p.className}`}
      placement={placement}
      allowedModes={TERMINAL_MODES}
      onPlacement={placeTerminal}
      widthTool="terminal"
      draggable
      resizable
      label={t('files.terminal.title')}
      {...way}
      dockFocusRing
      onDockEscape={focusComposer}
      contentOwnsEscape={!!p.shell}
      onClose={popover ? backToTermList : closeTerminalTool}
      closeTitle={popover ? t('files.terminal.back') : t('common.close')}
      closeInDock
    >
      {p.children}
      {lt.slide}
    </PlacementShell>
  )
}

const headTitle = (lead: ReactNode, title: ReactNode, edits: ReactNode): ReactNode => (
  <>
    {lead}
    {title}
    {edits}
  </>
)

function narrowHead(p: TermItemShellProps, title: ReactNode, cover: boolean) {
  return {
    title,
    ...(p.placement === 'popover' ? {} : { aside: null }),
    itemHead: !cover && (p.state || p.buttons) && <ItemHead end={p.state} buttons={p.buttons} />
  }
}

function wideHead(p: TermItemShellProps, title: ReactNode, listOff: boolean) {
  return {
    title,
    actions: (p.state || p.buttons) && (
      <>
        <span className="ih-acts">
          {p.state}
          {p.buttons}
        </span>
        <span className="ih-fw" />
      </>
    ),
    aside: listOff ? null : p.aside
  }
}
