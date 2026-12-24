// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, join } from 'path'
import type {
  AgentEvent,
  CreateWorktreeResult,
  IsolationSetup,
  Project,
  Session,
  SessionWorktree,
  ProjectWorktree,
  WorktreeCloseAction,
  WorktreeEntry,
  WorktreeFacts,
  WorktreeBranchPick,
  WorktreeSetupInfo
} from '@shared/protocol'
import { asProjectId, ownsWorktree, sessionRoot } from '@shared/protocol'
import type { Ports, WorktreeTake } from '../ports'
import { listedWorktree, relisted, type PersistedWorktree } from '../store/worktrees-meta'
import { worktreeBranch } from '@shared/worktree-names'
import { requireProject, requireSession } from './session-lookup'
import { logger } from '../platform/logger'
import { isWithinPath, nativePath } from '../platform/path-key'
import { reconcileWithGit } from './worktree-git-sync'
import { WorktreeLocks } from './worktree-locks'

const wlog = logger('worktree')

export const WORKTREES_DIR = join('.claude', 'worktrees')
const NAME_RE = /^[A-Za-z0-9._-]+$/

type DiskWorktree = { path: string; branch: string | null }

type CoordinatorPorts = Pick<
  Ports,
  'sessionStore' | 'projectStore' | 'worktreeMetaStore' | 'worktreeGit' | 'changes' | 'groupStore' | 'folders'
>

const fold = (name: string): string => name.trim().toLowerCase()

const listedOf = (meta: PersistedWorktree): ProjectWorktree => ({
  projectId: asProjectId(meta.projectId),
  path: meta.path,
  name: meta.name,
  branch: meta.branch,
  createdBranch: meta.createdBranch,
  createdAt: meta.createdAt ?? 0,
  ...(meta.outside && { outside: true as const })
})

const ownsPath = (s: Pick<Session, 'worktree'>, path: string): boolean => ownsWorktree(s) && s.worktree?.path === path

export class WorktreeCoordinator {
  public readonly locks: WorktreeLocks

  public constructor(
    private readonly ports: CoordinatorPorts,
    private readonly emit: (e: AgentEvent) => void
  ) {
    this.locks = new WorktreeLocks(ports)
  }

  public setupForProject(projectId: string): Promise<WorktreeSetupInfo> {
    return this.setup(requireProject(this.ports, projectId))
  }

  public initGitForProject(projectId: string): Promise<string | null> {
    return this.ports.worktreeGit.init(requireProject(this.ports, projectId).path)
  }

  public listForProject(projectId: string): ProjectWorktree[] {
    return this.listed(requireProject(this.ports, projectId).id)
  }

  private listed(projectId: string): ProjectWorktree[] {
    const nested = new Set(this.ports.sessionStore.listAllSessions().filter((s) => s.parentId && ownsWorktree(s)).map((s) => s.worktree!.path))
    return this.ports.worktreeMetaStore.listWorktreeMeta(projectId).filter((m) => listedWorktree(m) && !nested.has(m.path)).map(listedOf)
  }

  public async changedFiles(projectId: string, sessionId?: string): Promise<number> {
    const path = sessionId ? sessionRoot(requireSession(this.ports, sessionId)) : requireProject(this.ports, projectId).path
    return (await this.ports.worktreeGit.changedFiles?.(path).catch(() => 0)) ?? 0
  }

  public async createForProject(projectId: string, name: string, pick?: WorktreeBranchPick, take?: WorktreeTake): Promise<CreateWorktreeResult> {
    const project = requireProject(this.ports, projectId)
    if (!NAME_RE.test(name)) return { ok: false, reason: 'invalid' }
    if (this.nameTaken(project.id, name)) return { ok: false, reason: 'duplicate' }
    const existing = !!pick?.existing
    const base = await this.ports.changes.gitBranch(take?.from ?? project.path)
    if (!base && !existing) return { ok: false, reason: 'git', message: 'Not on a branch', field: 'branch' }
    const branch = worktreeBranch(pick, name)
    const folder = join(project.path, WORKTREES_DIR, name)
    let path: string
    try {
      path = await this.ports.worktreeGit.add(project.path, folder, branch, existing ? undefined : (base ?? undefined))
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, reason: 'git', message, field: message.includes(join(WORKTREES_DIR, name)) ? 'name' : 'branch' }
    }
    const refused = take && (await this.takeInto(project, take, path, branch))
    if (refused) return refused
    await this.seed(project, path, name)
    const meta: PersistedWorktree = { projectId: project.id, path, name, branch, base: base ?? '', createdBranch: !existing, madeBranch: existing ? undefined : branch, createdAt: Date.now() }
    this.ports.worktreeMetaStore.upsertWorktreeMeta(meta)
    this.emitList(project)
    return { ok: true, worktree: listedOf(meta) }
  }

  public async factsForPath(path: string): Promise<WorktreeFacts> {
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    if (!meta) throw new Error('Unknown worktree')
    return this.ports.worktreeGit.facts(path, meta.createdBranch ? meta.branch : 'HEAD', meta.base)
  }

  public isOutside(path: string): boolean {
    return !!this.ports.worktreeMetaStore.getWorktreeMeta(path)?.outside
  }

  public async removeListed(projectId: string, path: string): Promise<void> {
    const project = requireProject(this.ports, projectId)
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    if (meta?.outside) {
      await this.ports.folders?.worktreeRemoved(project.id, path)
      this.ports.worktreeMetaStore.upsertWorktreeMeta({ ...meta, dismissed: true })
    } else await this.removeFolder(project, path, true, meta?.createdBranch ? meta.branch : undefined)
    this.emitList(project)
  }

  private async removeFolder(project: Project, path: string, force: boolean, deleteBranch: string | undefined): Promise<void> {
    await this.ports.folders?.worktreeRemoved(project.id, path)
    await this.ports.worktreeGit.remove(project.path, path, { force, deleteBranch, forceDeleteBranch: force })
    this.ports.worktreeMetaStore.deleteWorktreeMeta(path)
  }

  private async takeInto(project: Project, take: WorktreeTake, path: string, branch: string): Promise<CreateWorktreeResult | undefined> {
    try {
      await this.ports.worktreeGit[take.by]?.(take.from, path)
      return undefined
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      wlog.warn(`changes not brought into ${path}: ${message}`)
      await this.ports.worktreeGit
        .remove(project.path, path, { force: true, deleteBranch: branch, forceDeleteBranch: true })
        .catch((err) => wlog.warn(`refused worktree ${path} not removed: ${err instanceof Error ? err.message : err}`))
      return { ok: false, reason: 'git', message, field: 'branch' }
    }
  }

  private nameTaken(projectId: string, name: string): boolean {
    const folded = fold(name)
    return (
      this.ports.groupStore.listGroups().some((g) => g.projectId === projectId && fold(g.name) === folded) ||
      this.ports.worktreeMetaStore.listWorktreeMeta(projectId).some((m) => listedWorktree(m) && fold(m.name) === folded)
    )
  }

  private async seed(project: Project, path: string, name: string): Promise<void> {
    this.ports.folders?.worktreeAdded(project.id, path, name)
    try {
      await this.ports.worktreeGit.seed(project.path, path)
    } catch (e) {
      wlog.warn(`seeding failed for ${path}: ${e instanceof Error ? e.message : e}`)
    }
  }

  public async setup(project: Project): Promise<WorktreeSetupInfo> {
    const [currentBranch, branches] = await Promise.all([
      this.ports.changes.gitBranch(project.path),
      this.ports.changes.listBranches(project.path)
    ])
    const isGit = currentBranch != null || branches.length > 0
    if (!isGit) return { isGit, currentBranch: null, branches: [], worktrees: [] }
    return { isGit, currentBranch, branches, worktrees: await this.entries(project) }
  }

  public async createForSession(project: Project, isolation: IsolationSetup): Promise<SessionWorktree> {
    if (isolation.adoptPath) return this.adopt(project, isolation)
    if (!NAME_RE.test(isolation.name)) throw new Error(`Invalid worktree name: ${isolation.name}`)
    const wtPath = join(project.path, WORKTREES_DIR, isolation.name)
    const base = isolation.createBranch ? isolation.base : undefined
    const realPath = await this.ports.worktreeGit.add(project.path, wtPath, isolation.branch, base)
    await this.seed(project, realPath, isolation.name)
    const wt: SessionWorktree = {
      path: realPath,
      name: isolation.name,
      branch: isolation.branch,
      base: isolation.base,
      createdBranch: isolation.createBranch
    }
    const madeBranch = wt.createdBranch ? wt.branch : undefined
    this.ports.worktreeMetaStore.upsertWorktreeMeta({ projectId: project.id, ...wt, madeBranch, createdAt: Date.now(), ...(isolation.nested && { nested: true }) })
    this.emitList(project)
    return wt
  }

  private async adopt(project: Project, isolation: IsolationSetup): Promise<SessionWorktree> {
    const path = isolation.adoptPath as string
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(path)
    const wt: SessionWorktree = {
      path,
      name: meta?.name ?? basename(path),
      branch: meta?.branch ?? isolation.branch,
      base: meta?.base ?? isolation.base,
      createdBranch: meta?.createdBranch ?? false
    }
    if (!meta) this.ports.worktreeMetaStore.upsertWorktreeMeta({ projectId: project.id, ...wt, createdAt: Date.now() })
    this.emitList(project)
    return wt
  }

  public factsFor(wt: SessionWorktree): Promise<WorktreeFacts> {
    return this.ports.worktreeGit.facts(wt.path, wt.branch, wt.base)
  }

  public async closeRuling(project: Project, wt: SessionWorktree, action: WorktreeCloseAction): Promise<void> {
    if (this.isOutside(wt.path)) return
    let ruling: 'keep' | 'remove' = action === 'remove' ? 'remove' : 'keep'
    if (action === 'auto') {
      const f = await this.factsFor(wt)
      ruling = f.uncommittedFiles === 0 && f.untrackedFiles === 0 && f.branchOnlyCommits === 0 ? 'remove' : 'keep'
    }
    if (ruling === 'keep') {
      this.markKept(project.id, wt)
      this.emitList(project)
      return
    }
    try {
      await this.removeFolder(project, wt.path, action === 'remove', wt.createdBranch ? wt.branch : undefined)
    } catch (e) {
      wlog.warn(`remove failed for ${wt.path}, keeping: ${e instanceof Error ? e.message : e}`)
      this.markKept(project.id, wt)
    }
    this.emitList(project)
  }

  public async reconcile(project: Project): Promise<boolean> {
    const joined = await reconcileWithGit(this.ports, project)
    if (joined === undefined) return false
    this.emitList(project)
    void this.locks.sync(project.id, project.path)
    return joined
  }

  private async managed(project: Project): Promise<DiskWorktree[] | undefined> {
    let disk: DiskWorktree[]
    try {
      disk = await this.ports.worktreeGit.list(project.path)
    } catch {
      return undefined
    }
    const prefix = join(project.path, WORKTREES_DIR)
    return disk.map((w) => ({ ...w, path: nativePath(w.path) })).filter((w) => isWithinPath(w.path, prefix))
  }

  private markKept(projectId: string, wt: SessionWorktree): void {
    const meta = this.ports.worktreeMetaStore.getWorktreeMeta(wt.path)
    this.ports.worktreeMetaStore.upsertWorktreeMeta(relisted({ ...wt, ...meta, projectId, keptAt: Date.now() }))
  }

  private async entries(project: Project): Promise<WorktreeEntry[]> {
    const managed = (await this.managed(project)) ?? []
    const sessions = this.ports.sessionStore.listAllSessions()
    const result: WorktreeEntry[] = []
    for (const w of managed) {
      const meta = this.ports.worktreeMetaStore.getWorktreeMeta(w.path)
      if (meta?.agentEntered || meta?.nested) continue
      const bound = sessions.find((s) => ownsPath(s, w.path))
      const entry: WorktreeEntry = {
        path: w.path,
        name: meta?.name ?? basename(w.path),
        branch: w.branch ?? meta?.branch ?? '',
        base: meta?.base ?? 'main',
        createdBranch: meta?.createdBranch ?? false,
        ...(bound ? { sessionId: bound.id, sessionTitle: bound.title } : {}),
        ...(bound ? {} : meta?.keptAt ? { keptAt: meta.keptAt } : {})
      }
      result.push(entry)
    }
    return result
  }

  private emitList(project: Project): void {
    this.emit({ type: 'worktrees.changed', projectId: project.id, worktrees: this.listed(project.id) })
  }
}
