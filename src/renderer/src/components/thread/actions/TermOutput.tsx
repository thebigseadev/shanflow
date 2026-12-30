// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useLayoutEffect, useRef, useState, type RefObject, type UIEvent } from 'react'
import { CmdWords } from './CmdWords'
import { shellTokens } from './shellTokens'
import { ExpandArrows } from '../../icons'
import { FactDot } from '../../lib/FactDot'
import { openInlineFromEvent } from '../../lib/openFile'
import { IconCopyButton } from '../prose/CopyButton'
import { COMMAND_NAME, commandDoc } from '../prose/inlineDoc'
import { useT } from '../../../i18n'

const SLACK_PX = 8

function useFollowTail(ref: RefObject<HTMLElement | null>, running: boolean): void {
  const lastHeight = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !running) return
    const prior = lastHeight.current
    if (prior === null || el.scrollTop + el.clientHeight >= prior - SLACK_PX) el.scrollTop = el.scrollHeight
    lastHeight.current = el.scrollHeight
  })
}

interface ReadingHold {
  shown: string | undefined
  onScroll: (e: UIEvent<HTMLElement>) => void
}

function useReadingHold(text: string | undefined, sliding: boolean): ReadingHold {
  const [reading, setReading] = useState(false)
  const [held, setHeld] = useState(text)
  const holds = sliding && reading
  if (!holds && held !== text) setHeld(text)
  const onScroll = (e: UIEvent<HTMLElement>): void => {
    const el = e.currentTarget
    setReading(el.scrollTop + el.clientHeight < el.scrollHeight - SLACK_PX)
  }
  return { shown: holds ? held : text, onScroll }
}

function CmdBand({ cmd }: { cmd: string }) {
  return (
    <div className="act-cmd">
      <span className="act-cmd-sig" aria-hidden="true">
        {'$ '}
      </span>
      <CmdWords tokens={shellTokens(cmd)} />
    </div>
  )
}

function TermLines({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {i > 0 && '\n'}
          {(l || i < lines.length - 1) && <span className="term-ln">{l}</span>}
        </Fragment>
      ))}
    </>
  )
}

function TermTools({ cmd }: { cmd: string }) {
  const t = useT()
  return (
    <div className="term-tools">
      <button
        className="term-tool"
        aria-label={t('thread.term.openViewer')}
        data-tip={t('thread.term.openViewer')}
        onClick={(e) => {
          e.stopPropagation()
          openInlineFromEvent(e, COMMAND_NAME, commandDoc(cmd))
        }}
      >
        <ExpandArrows />
      </button>
      <IconCopyButton className="term-tool" label={t('common.copy')} tip={t('common.copy')} getText={() => cmd} />
    </div>
  )
}

function ClipNote({ running }: { running: boolean }) {
  const t = useT()
  return (
    <div className="term-clip">
      {t('thread.term.earlierHidden')}
      {running && (
        <>
          <FactDot />
          {t('thread.term.showsWhenEnds')}
        </>
      )}
    </div>
  )
}

interface TermOutputProps {
  cmd: string | undefined
  output: string | undefined
  running: boolean
  clipped: boolean
}

export function TermOutput({ cmd, output, running, clipped }: TermOutputProps) {
  const term = useRef<HTMLDivElement>(null)
  const { shown, onScroll } = useReadingHold(output, running && clipped)
  useFollowTail(term, running)
  return (
    <div className="act-box term-box">
      {cmd && <CmdBand cmd={cmd} />}
      {clipped && output !== undefined && <ClipNote running={running} />}
      {shown !== undefined && (
        <div className="term" ref={term} onScroll={onScroll}>
          <TermLines text={shown} />
        </div>
      )}
      {cmd && <TermTools cmd={cmd} />}
    </div>
  )
}
