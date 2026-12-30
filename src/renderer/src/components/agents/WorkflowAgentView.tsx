// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState, type ReactNode } from 'react'
import type { WorkflowAgentProgress } from '@shared/protocol'
import { useStore, type ThreadItem } from '../../store'
import { fetchWorkflowAgentRun } from '../../store/helpers'
import type { SessionTask } from '../../store/types'
import { MarkdownText, renderItems } from '../thread'
import { useNow } from '../lib/useNow'
import { Dot, FactGap } from '../lib/FactDot'
import { delegatedPrompt, returnedBy, returnedResult, transcriptItems } from '../../tasks/task-transcript'
import { DelegatedTask } from './DelegatedTask'
import { earlierRun, StatusMark } from './PhaseAgents'
import { useT } from '../../i18n'
import { useSubAgentEffort } from './useSubAgentEffort'
import {
  agentFigures,
  STATUS_WORD,
  wfModelLabel,
  workflowAgentRowStatus,
  type AgentRowStatus
} from '../../tasks/workflow-progress'
import { taskSaid } from '../../tasks/task-said'
import { isTaskLive } from '../../tasks/task-status'
import { NODE, withNodes } from '../../i18n/rich'

function useAgentRun(agent: WorkflowAgentProgress): ThreadItem[] | undefined {
  const activeId = useStore((s) => s.activeId)
  const [read, setRead] = useState<{ version: string; items: ThreadItem[] }>()
  const { agentId } = agent
  const version = `${agent.state}:${agent.tokens ?? 0}:${agent.toolCalls ?? 0}`
  useEffect(() => {
    if (!activeId || !agentId) return
    let current = true
    void fetchWorkflowAgentRun(activeId, agentId).then((items) => {
      if (current) setRead({ version, items })
    })
    return () => {
      current = false
    }
  }, [activeId, agentId, version])
  return read?.items
}

function useRanOn(agent: WorkflowAgentProgress): { model: string | undefined; effort: string | undefined } {
  const supportedModels = useStore((s) => s.supportedModels)
  const model = agent.model ? wfModelLabel(agent.model, supportedModels) : undefined
  return { model, effort: useSubAgentEffort(agent.agentId, `${agent.state}:${agent.tokens ?? 0}`) }
}

function DockFact({ v }: { v: string | undefined }) {
  if (!v) return null
  return <span className="sd-v">{v}</span>
}

function AgentVitals({
  agent,
  st,
  at
}: {
  agent: WorkflowAgentProgress
  st: AgentRowStatus
  at: number | undefined
}) {
  const t = useT()
  const word = STATUS_WORD[st]
  const { tokens, tools, time } = agentFigures(agent, st, at)
  const { model, effort } = useRanOn(agent)
  const spend = !agent.cached
  const place = agent.cached ? earlierRun() : time
  const state = (
    <>
      <span className={`mk st-${st}`} aria-hidden="true">
        <StatusMark st={st} />
      </span>
      <span className="lw">{word}</span>
      {place && (
        <span className="el">
          <Dot />
          <FactGap />
          {place}
        </span>
      )}
    </>
  )
  return (
    <section className="strip-dock">
      <div className="sd-r1">{state}</div>
      <div className="sd-r2">
        <DockFact v={model} />
        <DockFact v={effort && t('schedules.bg.effort', { effort })} />
        {spend && (
          <>
            <span className="sd-v">{withNodes(t('schedules.bg.tokens', { count: agent.tokens ?? 0, n: NODE[0] }), <b>{tokens ?? '—'}</b>)}</span>
            <span className="sd-v">{withNodes(t('schedules.wf.toolsSlot', { count: tools ?? 0, n: NODE[0] }), <b>{tools ?? '—'}</b>)}</span>
          </>
        )}
      </div>
    </section>
  )
}

function Returned({ head, children }: { head: string; children: ReactNode }) {
  return (
    <div className="bt-response">
      <div className="bt-response-head">
        <span className="eyebrow">{head}</span>
      </div>
      <div className="bt-response-body agent-detail-body">{children}</div>
    </div>
  )
}

function agentReading(run: ThreadItem[] | undefined, agent: WorkflowAgentProgress, st: AgentRowStatus) {
  const steps = transcriptItems(run)
  const result = st === 'done' ? (returnedResult(run) ?? (agent.resultPreview && taskSaid(agent.resultPreview))) : undefined
  const last = steps[steps.length - 1]
  const echoed = result !== undefined && returnedBy(last) === result
  return {
    prompt: delegatedPrompt(run) ?? agent.promptPreview,
    shown: echoed ? steps.slice(0, -1) : steps,
    result,
    why: st === 'fail' ? agent.error : undefined
  }
}

function AgentSteps({ shown, running, ended }: { shown: ThreadItem[]; running: boolean; ended: boolean }) {
  const t = useT()
  if (shown.length > 0) return <div className="ad-transcript">{renderItems(shown)}</div>
  if (ended) return null
  return (
    <div className="ad-note">
      {t(running ? 'schedules.wf.stepsAppear' : 'schedules.wf.noTranscript')}
    </div>
  )
}

export function WorkflowAgentView({
  task,
  agent
}: {
  task: SessionTask | undefined
  agent: WorkflowAgentProgress
}) {
  const t = useT()
  const live = isTaskLive(task)
  const now = useNow(live)
  const st = workflowAgentRowStatus(agent, live, task?.status === 'completed')
  const run = useAgentRun(agent)
  const { prompt, shown, result, why } = agentReading(run, agent, st)

  return (
    <>
      <AgentVitals agent={agent} st={st} at={live ? now : task?.endTime} />
      <div className="wfa">
        {prompt && <DelegatedTask prompt={prompt} from={t('schedules.wf.theWorkflow')} />}
        {run && <AgentSteps shown={shown} running={st === 'run'} ended={Boolean(result || why)} />}
        {why && (
          <Returned head={t('schedules.run.failed')}>
            <div className="wfa-why">{why}</div>
          </Returned>
        )}
        {result && (
          <Returned head={t('schedules.wf.resultReturned')}>
            <MarkdownText text={result} />
          </Returned>
        )}
      </div>
    </>
  )
}
