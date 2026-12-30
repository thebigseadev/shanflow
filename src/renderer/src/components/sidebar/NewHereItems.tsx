// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { Project } from '@shared/protocol'
import { useStore } from '../../store'
import { IsoMark } from '../icons'
import { chordLabel } from '../lib/chords'
import { noGitPhrase } from '../lib/noGit'
import { NewSessionGlyph, TagGlyph } from './menu-glyphs'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'

const log = trace('sidebar')

export function NewHereItems({ project, onClose, onNewGroup }: { project: Project; onClose: () => void; onNewGroup: () => void }) {
  const selectProject = useStore((s) => s.selectProject)
  const openNew = useStore((s) => s.openNew)
  const startWorktreeName = useStore((s) => s.startWorktreeName)
  const loadGitInfo = useStore((s) => s.loadGitInfo)
  const git = useStore((s) => s.gitInfo[project.id])
  const noGit = git?.isGit === false
  const t = useT()
  useEffect(() => void loadGitInfo(project.id), [loadGitInfo, project.id])
  const act = (action: string, run: () => void) => (): void => {
    onClose()
    log('rail-menu', { action, projectId: project.id })
    run()
  }
  return (
    <>
      <button onClick={act('newSession', () => { selectProject(project.id); openNew() })}>
        <NewSessionGlyph />
        {t('chrome.palette.newSession')}
        <span className="key">{chordLabel('newSession')}</span>
      </button>
      <button disabled={noGit} data-tip={noGit ? noGitPhrase(git, t) : undefined} onClick={act('newWorktree', () => startWorktreeName(project.id))}>
        <IsoMark />
        {t('chrome.palette.newWorktree')}
      </button>
      <button onClick={act('newGroup', onNewGroup)}>
        <TagGlyph />
        {t('chrome.group.new')}
      </button>
    </>
  )
}
