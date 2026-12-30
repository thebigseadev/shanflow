// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { Session } from '@shared/protocol'
import { sessionEngine } from '@shared/engines'
import { useStore } from '../../store'
import { moveHeld, turnHolds } from '../../store/worktree-move'
import { Fork, IsoMark } from '../icons'
import { noGitPhrase } from '../lib/noGit'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { forkEngines } from './fork-engines'

const log = trace('sidebar')

export function ForkToWorktreeItem({ session, alone, onClose }: { session: Session; alone?: boolean; onClose: () => void }) {
  const t = useT()
  const held = useStore((s) => turnHolds(s, session.id))
  const git = useStore((s) => s.gitInfo[session.projectId])
  const noGit = git?.isGit === false
  const offered = useStore((s) => forkEngines(s, sessionEngine(session)).length > 0)
  const start = useStore((s) => s.startForkToWorktree)
  if (!offered) return null
  return (
    <>
      {alone && <div className="rail-div" />}
      <button
        disabled={noGit}
        aria-disabled={held ? true : undefined}
        data-tip={noGit ? noGitPhrase(git, t) : held ? t('chrome.move.waitsThis') : undefined}
        onClick={() => {
          if (held) return
          onClose()
          log('rail-menu', { action: 'forkToWorktree', sessionId: session.id })
          start(session.id)
        }}
      >
        <Fork />
        {t('chrome.palette.forkToWorktree')}
        {held && !noGit && <span className="rm-meta">{moveHeld()}</span>}
      </button>
    </>
  )
}

export function NewWorktreeRow({ sessionId, before, onClose }: { sessionId: string; before: string | null; onClose: () => void }) {
  const t = useT()
  const session = useStore((s) => s.sessions.find((x) => x.id === sessionId))
  const projectId = session?.projectId
  const held = useStore((s) => turnHolds(s, sessionId))
  const noGit = useStore((s) => !!projectId && s.gitInfo[projectId]?.isGit === false)
  const loadGitInfo = useStore((s) => s.loadGitInfo)
  const start = useStore((s) => s.startForkToWorktree)
  useEffect(() => {
    if (projectId) void loadGitInfo(projectId)
  }, [loadGitInfo, projectId])
  if (!session || noGit) return null
  return (
    <>
      <div className="rail-div" />
      <button
        aria-disabled={held ? true : undefined}
        data-tip={held ? t('chrome.move.waitsThis') : undefined}
        onClick={() => {
          if (held) return
          onClose()
          start(session.id, before)
        }}
      >
        <IsoMark />
        {t('thread.fork.newWorktree')}
        {held && <span className="rm-meta">{moveHeld()}</span>}
      </button>
    </>
  )
}
