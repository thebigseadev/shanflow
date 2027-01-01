// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { SmartRunGate, SmartRunResult, SmartRunType, SmartRunWorktree } from '@shared/protocol'
import type { SavedRows } from '../ports/saved-rows'
import { gatesOf } from './risk'
import { isRunType, typeOfContract } from './run-type'

export interface SmartRunRecord {
  id: string
  projectId: string
  worktree?: SmartRunWorktree
  dir?: string
  name: string
  description: string
  type: SmartRunType
  steps: string[]
  stop: string
  consequence: string
  risk: boolean
  gates: SmartRunGate[]
  allowed: string[]
  createdAt: number
  lastResult?: SmartRunResult
}

function migrate(raw: Record<string, unknown>): SmartRunRecord {
  const steps = Array.isArray(raw.steps)
    ? (raw.steps as string[])
    : typeof raw.start === 'string' && raw.start
      ? [raw.start]
      : []
  const lastResult = lastResultOf(raw.lastResult as Partial<SmartRunResult> | undefined, steps)
  const consequence = typeof raw.consequence === 'string' ? raw.consequence : ''
  const wt = raw.worktree as Partial<SmartRunWorktree> | undefined
  return {
    id: String(raw.id),
    projectId: String(raw.projectId),
    ...(typeof wt?.path === 'string' && { worktree: { path: wt.path, name: String(wt.name ?? '') } }),
    ...dirOf(raw.dir),
    name: typeof raw.name === 'string' ? raw.name : 'Run',
    description: typeof raw.description === 'string' ? raw.description : '',
    type: isRunType(raw.type) ? raw.type : typeOfContract(steps, consequence),
    steps,
    stop: typeof raw.stop === 'string' ? raw.stop : '',
    consequence,
    risk: raw.risk === true,
    gates: gatesOf(raw.gates),
    allowed: Array.isArray(raw.allowed) ? raw.allowed.filter((s): s is string => typeof s === 'string') : [],
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    ...(lastResult ? { lastResult } : {})
  }
}

const dirOf = (dir: unknown): { dir?: string } => (typeof dir === 'string' && dir ? { dir } : {})

function lastResultOf(last: Partial<SmartRunResult> | undefined, steps: string[]): SmartRunResult | undefined {
  if (!last || typeof last.at !== 'number') return undefined
  return {
    ok: last.ok === true,
    exitCode: typeof last.exitCode === 'number' ? last.exitCode : null,
    at: last.at,
    durationMs: typeof last.durationMs === 'number' ? last.durationMs : 0,
    stopped: last.stopped === true,
    stepStates: Array.isArray(last.stepStates) ? last.stepStates : steps.map(() => (last.ok ? 'complete' : 'failed')),
    ...(typeof last.cwd === 'string' ? { cwd: last.cwd } : {}),
    ...(Array.isArray(last.stepDurations) ? { stepDurations: last.stepDurations.filter((d) => typeof d === 'number') } : {})
  }
}

export class SmartRunStore {
  private readonly runs: SmartRunRecord[]

  public constructor(private readonly rows: SavedRows<object>) {
    this.runs = rows.all().map((row) => migrate(row as Record<string, unknown>))
  }

  private save(run: SmartRunRecord): void {
    this.rows.put(run.id, run)
  }

  public list(projectId: string): SmartRunRecord[] {
    return this.runs.filter((r) => r.projectId === projectId)
  }

  public get(runId: string): SmartRunRecord | undefined {
    return this.runs.find((r) => r.id === runId)
  }

  public create(projectId: string, name: string, description: string, worktree?: SmartRunWorktree): SmartRunRecord {
    const run: SmartRunRecord = {
      id: randomUUID(),
      projectId,
      ...(worktree && { worktree }),
      name,
      description,
      type: 'task',
      steps: [],
      stop: '',
      consequence: '',
      risk: false,
      gates: [],
      allowed: [],
      createdAt: Date.now()
    }
    this.runs.push(run)
    this.save(run)
    return run
  }

  public update(
    runId: string,
    patch: Partial<
      Pick<SmartRunRecord, 'name' | 'dir' | 'type' | 'steps' | 'stop' | 'consequence' | 'risk' | 'gates' | 'allowed' | 'lastResult'>
    >
  ): SmartRunRecord | undefined {
    const run = this.get(runId)
    if (!run) return undefined
    Object.assign(run, patch)
    run.gates = run.gates.filter((g) => run.steps.includes(g.step))
    run.allowed = run.allowed.filter((s) => run.steps.includes(s))
    this.save(run)
    return run
  }

  public copyTo(projectId: string, worktree: SmartRunWorktree): void {
    const mine = this.runs.filter((r) => r.projectId === projectId && !r.worktree)
    for (const { lastResult: _last, ...r } of mine) {
      const copy = { ...structuredClone(r), id: randomUUID(), worktree, createdAt: Date.now() }
      this.runs.push(copy)
      this.save(copy)
    }
  }

  public delete(runId: string): void {
    const i = this.runs.findIndex((r) => r.id === runId)
    if (i < 0) return
    this.runs.splice(i, 1)
    this.rows.delete(runId)
  }
}
