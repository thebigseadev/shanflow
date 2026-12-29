// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useShallow } from 'zustand/react/shallow'
import type { ProjectWorktree, WorktreeFacts } from '@shared/protocol'
import { useStore } from '../../store'
import type { State } from '../../store/types'
import { atWork, nestedUnder } from '../../store/nesting'
import { ConfirmSheet, factsLine, type Fact } from '../sidebar/FamilySheets'
import { trace } from '../lib/trace'
import './worktree.css'
import { getT, useT } from '../../i18n'
import { richT } from '../../i18n/rich'

const log = trace('sidebar')

const BranchMark = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="4.5" cy="3.75" r="1.75" />
    <circle cx="4.5" cy="12.25" r="1.75" />
    <circle cx="11.5" cy="3.75" r="1.75" />
    <path d="M4.5 5.5v5m1.75 1.75H8.5a3 3 0 0 0 3-3V5.5" strokeLinecap="round" />
  </svg>
)

export function wtFacts(f: WorktreeFacts): Fact[] {
  const t = getT()
  const facts: Fact[] = []
  if (f.uncommittedFiles) facts.push([f.uncommittedFiles, t('chrome.wt.uncommitted')])
  if (f.untrackedFiles) facts.push([f.untrackedFiles, t('chrome.gitMark.untrackedWord')])
  if (f.branchOnlyCommits) facts.push([f.branchOnlyCommits, t('chrome.wt.commitsOnlyHere', { count: f.branchOnlyCommits })])
  return facts
}

function reposLine(repos: readonly string[]): React.ReactNode {
  const others = repos.length - 1
  return richT(getT(), others ? 'chrome.wt.otherRepos' : 'chrome.wt.otherRepo', { folder: <code>{repos[0]}</code> }, { count: others })
}

function sessionFacts({ sessions, elsewhere, running }: WorktreeSessions, outside = false): Fact[] {
  if (!sessions) return []
  const t = getT()
  const leaving = outside ? 'chrome.wt.sessionsLeaveList' : 'chrome.wt.sessionsDeleted'
  const what = elsewhere ? richT(t, 'chrome.wt.sessionsDeletedOutside', { outside: <b>{elsewhere}</b> }, { count: sessions }) : t(leaving, { count: sessions })
  const facts: Fact[] = [[sessions, what]]
  if (running) facts.push([running, t('chrome.wt.running')])
  return facts
}

interface WorktreeSessions {
  sessions: number
  elsewhere: number
  running: number
}

export function worktreeSessions(s: State, { path, outside }: ProjectWorktree): WorktreeSessions {
  const inside = [...s.sessions, ...s.archivedSessions].filter((x) => x.worktree?.path === path)
  const elsewhere = outside ? [] : nestedUnder(s, inside.map((x) => x.id))
  const going = [...inside, ...elsewhere]
  return { sessions: going.length, elsewhere: elsewhere.length, running: going.filter((x) => atWork(s, x)).length }
}

export function RemoveWorktreeSheet({
  worktree,
  facts,
  onClose
}: {
  worktree: ProjectWorktree
  facts: WorktreeFacts
  onClose: () => void
}) {
  const removeWorktree = useStore((s) => s.removeWorktree)
  const flashHint = useStore((s) => s.flashHint)
  const going = useStore(useShallow((s) => worktreeSessions(s, worktree)))
  const work = wtFacts(facts)
  const repos = facts.otherRepos ?? []
  const leaving = sessionFacts(going, worktree.outside)
  const t = useT()
  return (
    <ConfirmSheet
      label={t('chrome.wt.removeLabel')}
      className="wt-remove"
      head={worktree.outside ? t('chrome.wt.removeFromList', { name: worktree.name }) : t('chrome.workspace.removeHead', { name: worktree.name })}
      aside={
        <span className="wt-chip">
          <BranchMark />
          {worktree.branch}
        </span>
      }
      body={
        work.length + repos.length + leaving.length > 0 ? (
          <>
            {work.length > 0 && <div>{factsLine(work)}</div>}
            {repos.length > 0 && <div>{reposLine(repos)}</div>}
            {leaving.length > 0 && <div>{factsLine(leaving)}</div>}
          </>
        ) : undefined
      }
      danger={{
        label: t(worktree.outside ? 'common.remove' : 'chrome.wt.remove'),
        title: t(
          worktree.outside ? 'chrome.wt.keepsAll' : worktree.createdBranch ? 'chrome.wt.deletesAll' : 'chrome.wt.keepsBranch'
        ),
        run: () => {
          log('worktree-remove', going)
          removeWorktree(worktree.projectId, worktree.path).catch((e: unknown) =>
            flashHint(e instanceof Error ? e.message : String(e), 6000)
          )
        }
      }}
      onClose={onClose}
    />
  )
}
