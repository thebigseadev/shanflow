// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { AGY_ACP_ID_PREFIX, AGY_DEFAULT_MODEL, agyAgentSessionId } from '@shared/antigravity'
import type { ExternalSession } from '../../ports'
import { AGY_IMPORTED_TURN, isUserStep, type LedgerEntry } from '../item-ids'
import type { PromptLedgers } from '../ledger'
import { changeStamp, conversationFile } from '../local/agy-data'
import { readAgySteps } from '../local/steps'
import type { AgySummaries } from '../local/summaries'
import { watchConversations } from '../local/watch'
import { historyFromSteps } from '../replay'
import type { AcpStep } from './acp-step'
import { renderHandoff } from './handoff-frame'
import type { AgyOwnSessions } from './own-sessions'
import type { SourceConversation } from './handoff-copy'
import type { AcpRecordStore } from './record'

export interface AgyImportsDeps {
  dataDir: () => string
  summaries: AgySummaries
  own: AgyOwnSessions
  record: AcpRecordStore
  ledgers: PromptLedgers
}

const HEX_ID = /^[0-9a-f]{32}$/
const AGY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const KEPT_READS = 4

export const importedCid = (agyId: string): string => `${AGY_ACP_ID_PREFIX}${agyId.replace(/-/g, '')}`

function agyIdOf(cid: string): string | undefined {
  const hex = cid.slice(AGY_ACP_ID_PREFIX.length)
  if (!cid.startsWith(AGY_ACP_ID_PREFIX) || !HEX_ID.test(hex)) return undefined
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export const importedEntries = (steps: readonly AcpStep[]): LedgerEntry[] =>
  steps.filter(isUserStep).map((s) => ({ anchor: s.id, kind: 'prompt', turnId: AGY_IMPORTED_TURN }))

export class AgyImports {
  private readonly read = new Map<string, { stamp: string; steps: AcpStep[] }>()

  public constructor(private readonly deps: AgyImportsDeps) {}

  public discover(folder: string): ExternalSession[] {
    return this.deps.summaries
      .inFolder(folder)
      .filter((s) => !this.deps.own.has(s.agyId))
      .map((s) => ({
        agentSessionId: agyAgentSessionId(importedCid(s.agyId)),
        engine: 'antigravity',
        model: AGY_DEFAULT_MODEL,
        title: s.title,
        createdAt: s.lastActiveAt,
        lastActiveAt: s.lastActiveAt,
        renamed: false
      }))
  }

  public pending(cid: string): string | undefined {
    const agyId = agyIdOf(cid)
    if (!agyId || this.deps.record.has(cid)) return undefined
    return this.deps.summaries.byId(agyId) ? agyId : undefined
  }

  public deletedInAgy(cid: string): boolean {
    const agyId = agyIdOf(cid)
    if (!agyId) return false
    const file = this.deps.summaries.byId(agyId)?.file ?? conversationFile(this.deps.dataDir(), agyId)
    return existsSync(dirname(file)) && !existsSync(file)
  }

  public isWorkflowAgent(cid: string): boolean {
    const agyId = agyIdOf(cid)
    return !!agyId && !this.deps.record.has(cid) && this.deps.summaries.isWorkflowAgent(agyId)
  }

  public folderOf(agyId: string): string | undefined {
    return this.deps.summaries.byId(agyId)?.folder
  }

  public steps(cid: string, agyId: string): AcpStep[] | undefined {
    const file = this.deps.summaries.byId(agyId)?.file
    return file ? this.readCached(cid, file) : undefined
  }

  public agentSteps(agentId: string): AcpStep[] | undefined {
    return AGY_ID.test(agentId) ? this.readCached(importedCid(agentId), conversationFile(this.deps.dataDir(), agentId)) : undefined
  }

  private readCached(cid: string, file: string): AcpStep[] | undefined {
    const stamp = changeStamp(file)
    const last = this.read.get(cid)
    if (last?.stamp === stamp) return last.steps
    const steps = readAgySteps(file, cid)
    this.read.delete(cid)
    if (!steps) return undefined
    this.read.set(cid, { stamp, steps })
    if (this.read.size > KEPT_READS) this.read.delete(this.read.keys().next().value!)
    return steps
  }

  public adopt(cid: string): void {
    const agyId = this.pending(cid)
    if (!agyId) return
    const steps = this.readable(cid, agyId)
    this.read.delete(cid)
    const summary = this.deps.summaries.byId(agyId)
    const cwd = summary?.folder ?? ''
    const entries = importedEntries(steps)
    const carry = summary?.elsewhere ? renderHandoff(historyFromSteps(steps, { cwd, entries, records: [] }))?.text : undefined
    const session = summary?.elsewhere ? { acpSessionId: '', pendingCarry: carry } : { acpSessionId: agyId }
    this.deps.record.together(() => {
      this.deps.record.seed(cid, steps, { ...session, cwd, dirs: [], nextIndex: steps.length })
      this.deps.ledgers.of(cid).adopt(entries, cwd)
    })
    this.deps.own.add(agyId)
  }

  public source(cid: string): SourceConversation | undefined {
    const agyId = this.pending(cid)
    if (!agyId) return undefined
    const steps = this.readable(cid, agyId)
    const meta = { k: 'meta' as const, acpSessionId: '', cwd: this.folderOf(agyId) ?? '', dirs: [], nextIndex: steps.length }
    return { conv: { steps, meta, nextIndex: steps.length }, entries: importedEntries(steps) }
  }

  private readable(cid: string, agyId: string): AcpStep[] {
    const steps = this.steps(cid, agyId)
    if (!steps) throw new Error('its history file can’t be read right now. Try again in a moment.')
    return steps
  }

  public watch(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    return watchConversations(this.deps.dataDir(), (agyId) => {
      if (this.deps.own.has(agyId)) return
      const folder = this.folderOf(agyId)
      if (folder) onSession(agyAgentSessionId(importedCid(agyId)), folder)
    })
  }
}
