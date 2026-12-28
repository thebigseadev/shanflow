// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useState, Fragment } from 'react'
import { langFromExt } from '@shared/file-lang'
import { ChevronRight, LayersMark, OkTick, ToolMark } from '../../icons'
import { FoldChevron } from './FoldChevron'
import { Diff } from '../../diff/Diff'
import { Crest } from './Crest'
import { FileLink, fullWindowTip } from './FileLink'
import { LivePhrase, VerbTarget } from './VerbTarget'
import { target } from '../../lib/actionVerb'
import { useShownStep } from '../../lib/profile-name'
import { ActionRow } from './ActionRow'
import { headerVerb } from './row-plan'
import { Delta, FailMark } from './StatusMarks'
import { DiffActs, PathCopy, PathRow, firstChangedLine } from './ActionBody'
import { leafName } from '../../lib/uniqueSuffix'
import { ThinkingRow } from '../prose/ThinkingRow'
import { groupSegments, mcpServer, sameItems, type ActionItem, type GroupMember, type GroupSegment, type WakeItem } from '../units'
import {
  editRollupNetDiff,
  editRollupSummary,
  groupCounts,
  liveNarration,
  wakeClause,
  workingMember
} from '../fold-summaries'
import { WakeRow } from './WakeRow'
import { useT } from '../../../i18n'

const settled = (items: ActionItem[]): ActionItem[] =>
  items.filter((it) => it.card.status !== 'running')

function ReadSubRow({ item }: { item: ActionItem }) {
  const t = useT()
  const [pathOpen, setPathOpen] = useState(false)
  const path = item.card.subtitle
  const name = target(item.card)
  return (
    <div className={`act-sub${pathOpen ? ' path-open' : ''}`}>
      <div className="sub-head" onClick={() => setPathOpen((o) => !o)}>
        <ToolMark kind="read" />
        <VerbTarget
          verb={headerVerb(item.card)}
          verbClass="sv"
          targetClass="sp"
          path={path}
          text={name}
          data-tip={fullWindowTip(name)}
        />
        <span className="sub-stat">
          {item.card.resultLabel && <span className="act-stat">{item.card.resultLabel}</span>}
          <OkTick />
        </span>
        <button
          className="sp-exp"
          aria-expanded={pathOpen}
          data-tip={t(pathOpen ? 'thread.action.hidePath' : 'thread.action.showPath')}
          onClick={(e) => {
            e.stopPropagation()
            setPathOpen((o) => !o)
          }}
        >
          <ChevronRight />
        </button>
      </div>
      {pathOpen && <PathRow path={path} />}
    </div>
  )
}

function SegmentRow({ seg }: { seg: GroupSegment }) {
  if (seg.kind === 'rollup') return <EditRollup path={seg.path} items={seg.items} />
  if (seg.kind === 'think') return <ThinkingRow item={seg.item} grouped />
  const { card } = seg.item
  if (card.kind === 'read' && card.status === 'done' && !card.images) return <ReadSubRow item={seg.item} />
  return <ActionRow item={seg.item} />
}

function GroupHead({
  items,
  live,
  wake
}: {
  items: ActionItem[]
  live?: GroupMember | undefined
  wake?: WakeItem | undefined
}) {
  const clauses = wake ? [wakeClause(wake.tasks)] : groupCounts(live ? settled(items) : items)
  const step = useShownStep(live)
  const phrase = step ? liveNarration(step) : ''
  return (
    <span className="gsum">
      {clauses.map((label, i) => (
        <Fragment key={label}>
          {i > 0 && ', '}
          <b>{label}</b>
        </Fragment>
      ))}
      {live && (
        <>
          {clauses.length > 0 && ', '}
          <Crest text={phrase.charAt(0).toLowerCase() + phrase.slice(1)} active className="g-live" />
        </>
      )}
    </span>
  )
}

export const GroupedActions = memo(function GroupedActions({
  items,
  wake,
  still
}: {
  items: GroupMember[]
  wake?: WakeItem | undefined
  still?: boolean | undefined
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const actions = items.filter((m): m is ActionItem => m.role === 'action')
  const failed = actions.some((it) => it.card.status === 'error')
  const out = actions.filter((it) => it.card.egress)
  const working = workingMember(items)
  const live = open || still ? undefined : working
  const kinds = new Set(actions.map((it) => it.card.kind))
  const allMcp = actions.every((it) => mcpServer(it.card))
  const mark =
    kinds.size === 1 && !wake ? (
      <ToolMark kind={actions[0]!.card.kind} tool={allMcp ? actions[0]!.card.tool : undefined} />
    ) : (
      <LayersMark />
    )

  return (
    <div className={`fold grp${open ? ' open' : ''}${failed ? ' bad' : ''}`}>
      <div
        className="grp-row"
        onClick={() => setOpen((o) => !o)}
      >
        {mark}
        <GroupHead items={actions} live={live} wake={wake} />
        {!open && out.length > 0 && (
          <span className="act-out" data-tip={t('thread.action.leavesTip')}>
            ↗ {t(out.every((it) => it.card.kind === 'web') ? 'thread.action.web' : 'thread.action.leaves')}
          </span>
        )}
        <FoldChevron
          open={open}
          label={t(open ? 'thread.action.collapseRun' : 'thread.action.expandRun')}
          chevClass="grp-chev"
          onToggle={() => setOpen((o) => !o)}
        />
      </div>
      {open && (
        <div className="grp-cards grp-steps">
          {wake?.tasks.map((t) => <WakeRow key={t.taskId} task={t} />)}
          {groupSegments(items).map((seg) => (
            <SegmentRow key={seg.kind === 'rollup' ? seg.items[0]!.id : seg.item.id} seg={seg} />
          ))}
        </div>
      )}
    </div>
  )
}, (prev, next) => sameItems(prev.items, next.items) && prev.wake === next.wake && prev.still === next.still)

export const EditRollup = memo(function EditRollup({
  path,
  items
}: {
  path: string
  items: ActionItem[]
}) {
  const [open, setOpen] = useState(false)
  const t = useT()
  const s = editRollupSummary(items)
  const net = editRollupNetDiff(items)
  const name = leafName(path)
  const firstDiff = items.find((it) => it.diff)?.diff
  const firstLine = firstDiff ? firstChangedLine(firstDiff.hunks) : undefined

  return (
    <div className={`fold grp${open ? ' open' : ''}${s.failed ? ' bad' : ''}`}>
      <div
        className="grp-row"
        onClick={() => setOpen((o) => !o)}
      >
        <ToolMark kind="edit" />
        {s.anyRunning ? (
          <LivePhrase verb={s.verb} anchor text={name} />
        ) : (
          <VerbTarget verb={s.verb} anchor path={path} text={name} />
        )}
        <span className="er-count">
          {t('thread.fold.countWord', { count: s.count, word: s.countWord })}
        </span>
        <Delta additions={s.additions} deletions={s.deletions} className="er-stat" />
        <span className="grp-stat">
          {s.failed && <FailMark output={items.find((it) => it.card.status === 'error')?.output ?? ''} />}
        </span>
        <FoldChevron
          open={open}
          label={t(open ? 'thread.action.collapseEdits' : 'thread.action.expandEdits')}
          chevClass="grp-chev"
          onToggle={() => setOpen((o) => !o)}
        />
      </div>
      {open && (
        <div className="grp-cards">
          <div className="er-path">
            <FileLink
              path={path}
              text={path}
              className="er-path-t act-openable"
              data-tip={fullWindowTip('file')}
            />
            <PathCopy text={path} what="path" />
          </div>
          {net && net.hunks.length > 0 && (
            <div className="act-box">
              <Diff hunks={net.hunks} lang={langFromExt(path)} signs />
            </div>
          )}
          <DiffActs path={path} hunks={net?.hunks ?? []} line={firstLine} />
        </div>
      )}
    </div>
  )
}, (prev, next) => prev.path === next.path && sameItems(prev.items, next.items))
