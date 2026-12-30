// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BranchInfo, CodeReviewTarget, GitCommit } from '@shared/protocol'
import { useT } from '../../i18n'

export const COMMITS = 5
const MAX_BRANCHES = 10

export interface Targets {
  base: string
  branches: { name: string; tag?: 'current' | 'fetched' }[]
  commits: GitCommit[]
  more: boolean
}

function branchRows(all: BranchInfo[], current: string | null): Targets['branches'] {
  const base = all.find((b) => b.isDefault)?.name
  const rest = all.filter((b) => b.name !== base && b.name !== current)
  const rows = [
    ...(current && current !== base ? [{ name: current, tag: 'current' as const }] : []),
    ...rest.filter((b) => !b.remote).map((b) => ({ name: b.name })),
    ...rest.filter((b) => b.remote).map((b) => ({ name: b.name, tag: 'fetched' as const }))
  ]
  return rows.slice(0, MAX_BRANCHES)
}

export async function readTargets(sessionId: string, from: { branches: Promise<BranchInfo[]>; current: Promise<string | null> }): Promise<Targets> {
  const [all, current, log] = await Promise.all([
    from.branches.catch(() => []),
    from.current.catch(() => null),
    window.api.gitLog(sessionId, 0).catch(() => ({ commits: [], more: false }))
  ])
  const base = all.find((b) => b.isDefault)?.name ?? 'main'
  return { base, branches: branchRows(all, current), commits: log.commits, more: log.more }
}

export function ReviewTargetItems({
  targets,
  files,
  shown,
  onPick,
  onMore
}: {
  targets: Targets
  files: number
  shown: number
  onPick: (t: CodeReviewTarget) => void
  onMore: () => void
}) {
  const commits = targets.commits.slice(0, shown)
  const t = useT()
  return (
    <>
      <button type="button" role="menuitem" className="cr-mi" onClick={() => onPick({ kind: 'uncommitted' })}>
        <span className="cr-mi-t">{t('composer.review.uncommitted')}</span>
        {files > 0 && <span className="cr-mi-d">{t('common.fileCount', { count: files })}</span>}
      </button>
      {targets.branches.length > 0 && <div className="cr-mh">{t('composer.review.branch', { base: targets.base })}</div>}
      {targets.branches.map((b) => (
        <button
          key={b.name}
          type="button"
          role="menuitem"
          className="cr-mi"
          onClick={() => onPick({ kind: 'branch', branch: b.name, base: targets.base })}
        >
          <span className="cr-mi-t">{b.name}</span>
          {b.tag && <span className="cr-mi-d">{t(b.tag === 'current' ? 'composer.review.current' : 'composer.review.fetched')}</span>}
        </button>
      ))}
      {commits.length > 0 && <div className="cr-mh">{t('composer.review.commit')}</div>}
      {commits.map((c) => (
        <button
          key={c.hash}
          type="button"
          role="menuitem"
          className="cr-mi"
          onClick={() => onPick({ kind: 'commit', sha: c.hash.slice(0, 7), title: c.subject })}
        >
          <span className="cr-sha">{c.hash.slice(0, 7)}</span>
          <span className="cr-mi-t">{c.subject}</span>
        </button>
      ))}
      {(targets.commits.length > shown || targets.more) && (
        <button type="button" role="menuitem" className="cr-mi more" onClick={onMore}>
          {t('composer.review.more')}
        </button>
      )}
    </>
  )
}
