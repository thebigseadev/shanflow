// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import { useT } from '../../../i18n'
import { cx } from '../../controls/Button'
import { ChevronRight } from '../../icons'
import { boardThingKey, type BoardGroup, type BoardRowOf, type BoardThingRow } from './board-item-outputs'
import { BoardItemGlyph } from './BoardItemGlyphs'
import { BoardOutputAbout, useThingFace } from './BoardItemOutput'
import { BoardItemRecord } from './BoardItemRecord'

interface GroupedRowProps {
  itemNumber: number
  row: BoardThingRow
  open: (() => void) | undefined
  tip: string | undefined
  missing?: boolean | undefined
  children: ReactNode
}

function GroupedRow({ itemNumber, row, open, tip, missing, children }: GroupedRowProps) {
  const t = useT()
  return (
    <li>
      <BoardItemRecord itemNumber={itemNumber} outputs={row.numbers} remove={t('board-item.output.remove')} open={open} className={cx('bdi-o bdi-in', missing && 'bdi-gone')} tip={tip}>
        {children}
        {open && <ChevronRight className="bdi-chev" />}
      </BoardItemRecord>
    </li>
  )
}

function CommitRow({ itemNumber, row }: { itemNumber: number; row: BoardRowOf<'commit'> }) {
  const { what, which, open, missing } = useThingFace(itemNumber, row)
  const { sha, about } = row.thing
  const tip = [typeof what === 'string' && what, about, [sha, ...row.stages].join(' · ')].filter(Boolean).join('\n')
  return (
    <GroupedRow itemNumber={itemNumber} row={row} open={open} tip={tip} missing={missing}>
      <span className="bdi-ox">
        <span className="bdi-what">{what}</span>
        {missing && <BoardOutputAbout missing about={about} />}
      </span>
      {which}
    </GroupedRow>
  )
}

function TestRunRow({ itemNumber, row }: { itemNumber: number; row: BoardRowOf<'tests'> }) {
  const { what, tip, open } = useThingFace(itemNumber, row)
  return (
    <GroupedRow itemNumber={itemNumber} row={row} open={open} tip={tip}>
      <span className="bdi-ox">
        <span className="bdi-what">{what}</span>
        <BoardOutputAbout about={row.thing.about} />
      </span>
    </GroupedRow>
  )
}

function TestRunsName({ rows }: { rows: readonly BoardRowOf<'tests'>[] }) {
  const t = useT()
  const failed = rows.filter((row) => row.thing.failed > 0).length
  return (
    <>
      {t('board-item.output.testRuns', { count: rows.length })}
      {failed > 0 && (
        <>
          {' · '}
          <span className="bdi-bad">{t('board-item.output.testRunsFailed', { count: failed })}</span>
        </>
      )}
    </>
  )
}

export function BoardItemGroup({ itemNumber, group, stages }: { itemNumber: number; group: BoardGroup; stages: readonly string[] }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button className="bdi-o bdi-group" aria-expanded={open} onClick={() => setOpen(!open)}>
        <BoardItemGlyph kind={group.kind} />
        <span className="bdi-ox bdi-what">
          {group.kind === 'tests' ? <TestRunsName rows={group.rows} /> : t('board-item.output.commits', { count: group.rows.length })}
        </span>
        {stages.length > 0 && <span className="bdi-of">{stages.join(', ')}</span>}
        <ChevronRight className="bdi-chev" />
      </button>
      {open && (
        <ul className="bdi-ol">
          {group.kind === 'tests'
            ? group.rows.map((row) => <TestRunRow key={boardThingKey(row)} itemNumber={itemNumber} row={row} />)
            : group.rows.map((row) => <CommitRow key={boardThingKey(row)} itemNumber={itemNumber} row={row} />)}
        </ul>
      )}
    </li>
  )
}
