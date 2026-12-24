// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useState, type ReactNode } from 'react'
import type { ActionCard } from '@shared/protocol'
import { OkTick, ToolMark } from '../../icons'
import { FoldChevron } from './FoldChevron'
import { ActionBody } from './ActionBody'
import { Delta, FailMark } from './StatusMarks'
import { LivePhrase, VerbTarget } from './VerbTarget'
import { bodyPlan, rowHeader } from './row-plan'
import { useShownStep } from '../../lib/profile-name'
import { useNow } from '../../lib/useNow'
import { fmtDuration } from '../../lib/format'
import type { ActionItem } from '../units'
import { useStore } from '../../../store'
import { useOpenSteps } from '../thread-engine'
import { isBrowserTool } from '../../browser/browserRow'
import { extensionAskRecord } from '@shared/extension-ask'
import { ExtensionAskLine } from '../gates/ExtensionAskCard'
import { ToolPics, cardPics } from './ToolPics'
import { getT, useT } from '../../../i18n'

function TaskStatus({ phrase }: { phrase?: string | undefined }) {
  const t = useT()
  const text = phrase ?? t('thread.action.working')
  return (
    <span className="act-run prog">
      <span className="sp" />
      <span className="act-run-t">{text}</span>
    </span>
  )
}

const CLOCK_FLOOR_S = 2

function RunningElapsed({ item }: { item: ActionItem }) {
  const now = useNow()
  const base = item.progressS ?? 0
  const since = item.progressAt ? (now - item.progressAt) / 1000 : 0
  const elapsed = base + since
  if (elapsed < CLOCK_FLOOR_S) return null
  return <span className="act-elapsed num">{fmtDuration(Math.floor(elapsed))}</span>
}

function Stat({ item, progress }: { item: ActionItem; progress?: string | undefined }) {
  const { card, diff } = item
  if (card.status === 'running') {
    if (card.kind === 'task') return <TaskStatus phrase={progress} />
    return item.progressS !== undefined ? <RunningElapsed item={item} /> : null
  }
  if (card.status === 'error') return <FailMark output={item.output} />
  const speaks = !!diff && (diff.additions > 0 || diff.deletions > 0)
  return (
    <span className="act-status">
      {speaks ? (
        <Delta additions={diff.additions} deletions={diff.deletions} />
      ) : (
        card.resultLabel && <span className="act-stat">{card.resultLabel}</span>
      )}
      <OkTick />
    </span>
  )
}

const NO_DOORWAY = { title: undefined, onOpen: undefined }

function useBrowserDoorway(card: ActionCard): { title: string | undefined; onOpen: (() => void) | undefined } {
  const open = useStore((s) => s.openBrowserAtFront)
  return isBrowserTool(card.tool) ? { title: getT()('thread.action.showInBrowser'), onOpen: open } : NO_DOORWAY
}

export const ActionRow = memo(function ActionRow({
  item,
  nested,
  progress
}: {
  item: ActionItem
  nested?: ReactNode | undefined
  progress?: string | undefined
}) {
  const t = useT()
  const { card } = item
  const openSteps = useOpenSteps()
  const [manualOpen, setManualOpen] = useState(() => openSteps?.get(item.id))
  const running = card.status === 'running'
  const open = manualOpen ?? (card.kind === 'task' && running)
  const toggle = (): void => {
    openSteps?.set(item.id, !open)
    setManualOpen(!open)
  }
  const plan = bodyPlan(item, !!nested)
  const head = rowHeader(useShownStep(item))
  const doorway = useBrowserDoorway(card)

  const asked = extensionAskRecord(card, item.output)
  const row = (
    <div className={`act${open ? ' open' : ''}`}>
      <div className={`act-h${plan ? ' expandable' : ''}`} onClick={plan ? toggle : undefined}>
        <ToolMark kind={card.kind} tool={card.tool} />
        {running ? (
          <LivePhrase verb={head.verb} anchor={head.anchor} text={head.text} />
        ) : (
          <VerbTarget {...head} title={head.title ?? doorway.title} onOpen={doorway.onOpen} />
        )}
        {card.egress && (
          <span className="act-out" data-tip={t('thread.action.leavesTip')}>
            ↗ {t(card.kind === 'web' ? 'thread.action.web' : 'thread.action.leaves')}
          </span>
        )}
        <ToolPics pics={cardPics(item)} />
        <Stat item={item} progress={progress} />
        {plan && (
          <FoldChevron
            open={open}
            label={t(open ? 'thread.action.hideDetails' : 'thread.action.showDetails')}
            chevClass="act-chev"
            onToggle={toggle}
          />
        )}
      </div>
      {open && plan && <ActionBody item={item} plan={plan} nested={nested} />}
    </div>
  )
  return asked ? <WithAskLine line={<ExtensionAskLine record={asked} />} row={row} failed={card.status === 'error'} /> : row
})

function WithAskLine({ line, row, failed }: { line: ReactNode; row: ReactNode; failed: boolean }) {
  return (
    <>
      {!failed && line}
      {row}
      {failed && line}
    </>
  )
}

