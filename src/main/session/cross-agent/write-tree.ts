// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { AgentEngine } from '@shared/protocol'
import { holdsWork } from '@shared/worktree-work'
import type { WorktreeGitService } from '../../ports'

type TreeGit = Pick<WorktreeGitService, 'agentRepo' | 'add' | 'seed' | 'facts' | 'remove'>

export interface WriteTree {
  cwd: string
  branch: string
  finish(): Promise<string>
}

export async function openWriteTree(git: TreeGit, root: string, engine: AgentEngine): Promise<WriteTree> {
  const name = `${engine}-${randomUUID().slice(0, 10)}`
  const branch = `xa/${name}`
  const destination = join(root, '.claude', 'worktrees', `xa-${name}`)
  const head = (await git.agentRepo?.(root, destination))?.head
  if (!head) throw new Error('A worktree needs a git repository with a commit.')
  const cwd = await git.add(root, destination, branch, head)
  const label = `Branch ${branch} in ${cwd}`
  const finish = async (): Promise<string> => {
    try {
      const facts = await git.facts(cwd, branch, head)
      const { uncommittedFiles, untrackedFiles, files, additions, deletions, otherRepos } = facts
      if (!holdsWork(facts) && (await git.agentRepo?.(cwd))?.head === head) {
        await git.remove(root, cwd, { force: false, deleteBranch: branch })
        return 'No changes. The temporary worktree was removed.'
      }
      return `${label}. ${files} tracked files changed (+${additions} -${deletions}), ${uncommittedFiles} uncommitted, ${untrackedFiles} untracked.${otherRepos ? ` Separate Git repositories inside it (contents not counted above): ${otherRepos.join(', ')}.` : ''}`
    } catch {
      return label + '. Check the worktree manually. Git could not finish the inspection or cleanup.'
    }
  }
  try {
    await git.seed(root, cwd)
  } catch (err) {
    throw new Error(String(err) + '. ' + await finish())
  }
  return { cwd, branch, finish }
}
