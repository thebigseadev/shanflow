// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { sessionStatus } from '../../store/session-status'
import { ladderYield } from '../lib/overlay/useAppPopover'
import { IntegrateMenuView, type IntegrateMenuProps } from './IntegrateMenuView'

export function IntegrateMenu(props: IntegrateMenuProps): React.JSX.Element {
  const { sessionId } = props
  const openReviewScoped = useStore((s) => s.openReviewScoped)
  const setCompareBase = useStore((s) => s.setCompareBase)
  const probe = useStore((s) => s.probeReviewVcs)
  return (
    <IntegrateMenuView
      {...props}
      turnRunning={useStore((s) => sessionStatus(s, sessionId) === 'running')}
      createdRequests={useStore((s) => s.createdRequests)}
      onRefresh={() => void probe(sessionId)}
      onReadBranch={(base) => openReviewScoped(sessionId, base)}
      onWorkingChanges={() => setCompareBase(sessionId, null)}
      yieldWhen={ladderYield}
    />
  )
}
