// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AcpStep } from '../acp/acp-step'
import { changeStamp, conversationFile, readDb, summariesFile } from './agy-data'
import { textAt } from './proto'
import { readAgySteps } from './steps'

const CALL = 'select step_payload from steps where step_type = 132 and instr(step_payload, ?) > 0'
const STATUS = 'select status from conversation_summaries where conversation_id = ?'
const LATEST_REPLY = 'select data from gen_metadata order by rowid desc limit 1'
const TIER = /^(.+?)(?:-tiered)?-(minimal|low|medium|high|xhigh|max)$/
const RUNNING = 'CASCADE_RUN_STATUS_RUNNING'
const STARTED = /"conversationId":\s*"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"/

export const startedAgent = (answer: string): string | undefined => STARTED.exec(answer)?.[1]

export interface RanOn {
  model: string
  effort?: string | undefined
}

function ranOnOf(reply: Uint8Array | undefined): RanOn | undefined {
  const id = textAt(reply, [1, 19])
  const variant = textAt(reply, [3, 28])
  const tier = TIER.exec(variant) ?? TIER.exec(id)
  if (tier) return { model: tier[1]!, effort: tier[2]! }
  return id ? { model: id } : undefined
}

export class AgySubAgents {
  private readonly read = new Map<string, { stamp: string; steps: AcpStep[] }>()
  private readonly ran = new Map<string, { stamp: string; on: RanOn | undefined }>()

  public constructor(private readonly dataDir: () => string) {}

  public answerTo(parentAgyId: string, callId: string): string | undefined {
    const row = readDb(conversationFile(this.dataDir(), parentAgyId), (db) => db.prepare(CALL).get(Buffer.from(callId)) as { step_payload: Uint8Array } | undefined, undefined)
    const answer = textAt(row?.step_payload, [140, 2, 1])
    return startedAgent(answer) ? answer : undefined
  }

  public running(agentId: string): boolean {
    const row = readDb(summariesFile(this.dataDir()), (db) => db.prepare(STATUS).get(agentId) as { status: string } | undefined, undefined)
    return row?.status === RUNNING
  }

  public steps(agentId: string): AcpStep[] | undefined {
    const file = conversationFile(this.dataDir(), agentId)
    const stamp = changeStamp(file)
    const last = this.read.get(agentId)
    if (last?.stamp === stamp) return last.steps
    const steps = readAgySteps(file, agentId)
    if (steps) this.read.set(agentId, { stamp, steps })
    return steps
  }

  public ranOn(agentId: string): RanOn | undefined {
    const file = conversationFile(this.dataDir(), agentId)
    const stamp = changeStamp(file)
    const last = this.ran.get(agentId)
    if (last?.stamp === stamp) return last.on
    const row = readDb(file, (db) => db.prepare(LATEST_REPLY).get() as { data: Uint8Array } | undefined, undefined)
    const on = ranOnOf(row?.data)
    this.ran.set(agentId, { stamp, on })
    return on
  }

  public forget(agentId: string): void {
    this.ran.delete(agentId)
    this.read.delete(agentId)
  }
}
