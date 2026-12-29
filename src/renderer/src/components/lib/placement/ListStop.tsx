// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { toggleListOff, useListOff, type ListTool, type WidePlacement } from './listOff'
import { toolListWidth } from './widths'
import { ListStopProvider, SplitLayout, useProbeHost, useStopState, useWide, type ListStop } from './ListLayout'

export { LIST_STOP, ListStopProvider, useListStop, useWide, SplitLayout, ListEdge } from './ListLayout'
export type { ListStop } from './ListLayout'

export function useListSplit(
  tool: ListTool,
  placement: WidePlacement,
  open: boolean,
  at: { itemKey?: unknown; host?: string; routerEsc?: boolean } = {}
): { stop: ListStop; probe: ReactNode } {
  const { itemKey } = at
  const [host, probe] = useProbeHost(at.host)
  const wide = useWide(host, placement === 'full')
  const off = useListOff(tool, placement)
  const stop = useStopState({
    wide,
    off,
    flipOff: () => toggleListOff(tool, placement),
    list: toolListWidth(tool),
    open,
    itemKey,
    routerEsc: at.routerEsc ?? placement === 'window'
  })
  return { stop, probe }
}

export function ListSplit({
  tool,
  placement,
  list,
  item,
  itemKey
}: {
  tool: ListTool
  placement: WidePlacement
  list: ReactNode
  item: ReactNode
  itemKey?: unknown
}): React.JSX.Element {
  const { stop, probe } = useListSplit(tool, placement, item != null, { itemKey })
  return (
    <ListStopProvider value={stop}>
      <SplitLayout stop={stop} list={list} item={item} tool={tool} />
      {probe}
    </ListStopProvider>
  )
}
