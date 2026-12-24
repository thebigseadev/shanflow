// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import type {
  AgentEngine,
  EngineUnavailableReason,
  IsolationSetup,
  ModelId,
  PermissionMode,
  Session,
  StartProposal,
  StartSetup,
  ThinkingMode,
  WorktreeSetupInfo
} from '@shared/protocol'
import { isRunOnlyEffort } from '@shared/protocol'
import { engineModelId, enginesWith, modelEngine, planAllowed, sessionEngine } from '@shared/engines'
import { startTitle } from '@shared/nesting'
import { freeName, slugFromTask, stripWtPrefix, worktreeNameFromTitle } from '@shared/worktree-names'
import type { Ports } from '../../ports'
import { WORKTREES_DIR, type WorktreeCoordinator } from '../worktree-coordinator'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { StartRequest } from '../messaging/cross-session-tools'
import type { EngineGate } from './engine-gate'

export interface StartPlannerDeps {
  ports: Pick<Ports, 'projectStore' | 'worktreeGit'>
  worktrees: Pick<WorktreeCoordinator, 'setup'>
  config: Pick<TurnConfigResolver, 'effectiveOptions'>
  engines: Pick<EngineGate, 'unavailable'>
}

const NOT_GIT: WorktreeSetupInfo = { isGit: false, currentBranch: null, branches: [], worktrees: [] }

interface PlanCall {
  parent: Session
  setup: WorktreeSetupInfo
  given: Set<string>
  availability: Map<AgentEngine, Promise<EngineUnavailableReason | undefined>>
}

interface EngineChoice {
  asked: AgentEngine
  engine: AgentEngine
  folder: StartSetup['folder']
}

export class StartPlanner {
  public constructor(private readonly deps: StartPlannerDeps) {}

  public async plan(parent: Session, requests: StartRequest[]): Promise<StartProposal[]> {
    const call: PlanCall = {
      parent,
      setup: await this.setupFor(parent, requests),
      given: await this.folderNames(parent),
      availability: new Map()
    }
    const proposals: StartProposal[] = []
    for (const [index, request] of requests.entries()) proposals.push(await this.propose(call, request, index))
    return proposals
  }

  private async propose(call: PlanCall, request: StartRequest, index: number): Promise<StartProposal> {
    const title = startTitle(request.title, index)
    const asked = request.engine ?? sessionEngine(call.parent)
    const reason = await this.unavailable(call, asked)
    const engine = reason ? ((await this.fallback(call, asked)) ?? asked) : asked
    const worktreeBranch = request.kind === 'task' && call.setup.isGit ? freeWorktreeBranch(call.setup, title, call.given, request.worktreeName) : undefined
    const folder = worktreeBranch && request.worktree ? 'worktree' : 'here'
    return {
      index,
      title,
      kind: request.kind,
      brief: request.brief.trim(),
      ...(request.target ? { target: request.target } : {}),
      plan: this.setupPlan(call.parent, request, { asked, engine, folder }),
      ...(worktreeBranch ? { worktreeBranch } : {}),
      ...(worktreeBranch && request.worktreeName ? { worktreeName: stripWtPrefix(worktreeBranch) } : {}),
      ...(reason ? { unavailable: { engine: asked, reason } } : {})
    }
  }

  private async fallback(call: PlanCall, asked: AgentEngine): Promise<AgentEngine | undefined> {
    for (const other of [sessionEngine(call.parent), ...enginesWith((c) => c.nests)]) if (other !== asked && !(await this.unavailable(call, other))) return other
    return undefined
  }

  private unavailable(call: PlanCall, engine: AgentEngine): Promise<EngineUnavailableReason | undefined> {
    const known = call.availability.get(engine) ?? this.deps.engines.unavailable(engine)
    call.availability.set(engine, known)
    return known
  }

  private async setupFor(parent: Session, requests: StartRequest[]): Promise<WorktreeSetupInfo> {
    const project = this.deps.ports.projectStore.getProject(parent.projectId)
    if (!project || !requests.some((r) => r.kind === 'task')) return NOT_GIT
    return this.deps.worktrees.setup(project).catch(() => NOT_GIT)
  }

  private async folderNames(parent: Session): Promise<Set<string>> {
    const root = this.deps.ports.projectStore.getProject(parent.projectId)?.path ?? parent.projectPath
    const names = (await this.deps.ports.worktreeGit.folders?.(join(root, WORKTREES_DIR))) ?? []
    return new Set(names.map((n) => n.toLowerCase()))
  }

  private setupPlan(parent: Session, request: StartRequest, choice: EngineChoice): StartSetup {
    const { asked, engine, folder } = choice
    const review = request.kind === 'review'
    const inherited = this.deps.config.effectiveOptions(parent)
    const same = engine === sessionEngine(parent)
    const model = this.model(request, asked, engine) ?? (same ? inherited.model : undefined)
    const effort: ThinkingMode | undefined = request.effort ?? (same ? clampEffort(inherited.thinking) : undefined)
    const mode: PermissionMode = review || (inherited.permissionMode === 'plan' && !planAllowed(engine)) ? 'default' : inherited.permissionMode
    return { engine, folder: review ? 'here' : folder, mode, ...(model ? { model } : {}), ...(effort ? { effort } : {}) }
  }

  private model(request: StartRequest, asked: AgentEngine, engine: AgentEngine): ModelId | undefined {
    const raw = request.model?.trim()
    if (!raw) return undefined
    const id = engineModelId(asked, raw)
    return modelEngine(id) === engine ? id : undefined
  }
}

function clampEffort(thinking: ThinkingMode): ThinkingMode {
  return isRunOnlyEffort(thinking) ? 'high' : thinking
}

export function freeWorktreeBranch(setup: WorktreeSetupInfo, title: string, given = new Set<string>(), asked = ''): string {
  const branches = new Set(setup.branches.map((b) => b.name))
  const worktrees = new Set(setup.worktrees.map((w) => w.name))
  const taken = (s: string): boolean => branches.has(`wt/${s}`) || worktrees.has(s) || given.has(s)
  const name = freeName(worktreeNameFromTitle(stripWtPrefix(asked)) || slugFromTask(title) || 'task', taken)
  given.add(name)
  return `wt/${name}`
}

export function planWorktree(setup: WorktreeSetupInfo, title: string): IsolationSetup {
  const branch = freeWorktreeBranch(setup, title)
  return { branch, createBranch: true, base: setup.currentBranch ?? 'main', name: stripWtPrefix(branch) }
}
