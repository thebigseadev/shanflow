// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { CodeReviewTarget } from '@shared/protocol'
import type { HistoryVM } from '../../review/history/historyModel'
import { CodeReviewGlyph } from '../icons'
import { useDismiss } from '../lib/overlay/useDismiss'
import { closeToButton, menuItems, roveMenu } from '../lib/menu-nav'
import { trace } from '../lib/trace'
import { CommitPicker } from '../../review/history/CommitPicker'
import { COMMITS, ReviewTargetItems, type Targets } from '../composer/reviewTargetRows'
import { FindingGlyph } from './FindingCount'
import { useT } from '../../i18n'
import { Button } from '../controls'

const log = trace('review')

export interface DoorProps {
  busy: boolean
  found: number
  listed: boolean
  files: number
  history: HistoryVM
  loadTargets: () => Promise<Targets>
  onWalk?: (() => void) | undefined
  onReview: (target: CodeReviewTarget) => void
}

export function CodeReviewDoorView({ busy, found: n, listed, onWalk, ...menu }: DoorProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const close = (): void => closeToButton(menuRef.current, btnRef.current, () => setOpen(false))
  useDismiss(open, [btnRef, menuRef], close)
  useEffect(() => {
    if (busy) setOpen(false)
  }, [busy])
  const walking = !busy && n > 0
  const onClick = (): void => {
    if (walking) return onWalk?.()
    setOpen(!open)
  }
  return (
    <>
      {open && <DoorMenu {...menu} menuRef={menuRef} close={close} />}
      <Button
        small
        ref={btnRef}
        className={`crc-door${open ? ' on' : ''}`}
        disabled={busy || (!listed && !walking)}
        aria-haspopup={walking ? undefined : 'menu'}
        aria-expanded={walking ? undefined : open}
        data-tip={walking ? t('review.door.walk') : undefined}
        onClick={onClick}
      >
        <CodeReviewGlyph />
        {busy ? t('review.door.reviewing') : t('review.door.name')}
        {walking && (
          <span className="crc-fnd">
            <FindingGlyph />
            {n}
          </span>
        )}
      </Button>
    </>
  )
}

function DoorMenu({
  files,
  history,
  loadTargets,
  onReview,
  menuRef,
  close
}: Omit<DoorProps, 'busy' | 'found' | 'listed' | 'onWalk'> & {
  menuRef: RefObject<HTMLDivElement | null>
  close: () => void
}) {
  const t = useT()
  const [targets, setTargets] = useState<Targets | null>(null)
  const [commits, setCommits] = useState(false)
  useEffect(() => {
    let gone = false
    void loadTargets().then((found) => !gone && setTargets(found))
    return () => {
      gone = true
    }
  }, [])
  useEffect(() => {
    if (targets) menuRef.current?.querySelector<HTMLElement>('.cr-mi')?.focus()
  }, [targets])
  const pick = (target: CodeReviewTarget): void => {
    log('codeReview.door', { kind: target.kind })
    close()
    onReview(target)
  }
  const more = (): void => {
    history.list()
    setCommits(true)
  }
  if (!targets && !commits) return null
  return (
    <div
      ref={menuRef}
      className={`crc-menu${commits ? ' commits' : ''}`}
      role="menu"
      aria-label={t('review.door.name')}
      onKeyDown={(e) => roveMenu(e, menuItems(menuRef.current!))}
    >
      {commits ? (
        <CommitPicker
          page={history.state ?? { commits: [], more: false, loading: true, loaded: false }}
          empty={t('review.door.noCommits')}
          onMore={history.more}
          onPick={(c) => pick({ kind: 'commit', sha: c.hash.slice(0, 7), title: c.subject })}
        />
      ) : (
        targets && (
          <>
            <div className="cr-mh">{t('review.door.name')}</div>
            <ReviewTargetItems targets={targets} files={files} shown={COMMITS} onPick={pick} onMore={more} />
          </>
        )
      )}
    </div>
  )
}
