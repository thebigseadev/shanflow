// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { AgentEngine, EngineState, ModelId, PermissionMode, ScheduleDraft, ThinkingMode } from '@shared/protocol'
import { ENGINE_NAME, capsOf, isExternalEngine, sessionEngine } from '@shared/engines'
import { runMode, switchedMode } from '@shared/modes'
import { engineDefaults } from '@shared/options'
import { modeWord } from '@shared/session-words'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../store'
import { ENGINE_MARK, GitBranch, Shield, ShieldOff } from '../icons'
import { modelShortLabel } from '../lib/model-label'
import { appTierOf, engineModels, newViewEngine, offeredEngines } from '../composer/engine-models'
import { isWorkflowTier, rungsFor, effortPillLabel } from '../composer/effort-rungs'
import { modesFor } from '../composer/mode-options'
import { BLOCKING_STATES, STATUS_WORD } from '../engines/engine-copy'
import { engineStateWord } from '../engines/engine-words'
import type { State } from '../../store/types'
import { FactDot } from '../lib/FactDot'
import { ChevMark } from './marks'
import { OptionRow, PickMenu, useMenuTrigger } from './RunsInPicker'
import { getT, useT } from '../../i18n'

export interface RunsOn {
  engine: AgentEngine
  model: ModelId
  effort: ThinkingMode
  mode: PermissionMode
}

export function useRunsOn(draft: ScheduleDraft): { value: RunsOn; opened: RunsOn } {
  const settings = useStore((s) => s.projects.find((p) => p.id === draft.projectId)?.settings)
  const app = useStore(useShallow(appTierOf))
  const appMode = useStore((s) => s.permissionMode)
  const defaultEngine = useStore(newViewEngine)
  const engine = draft.engine ?? defaultEngine
  const defaults = engineDefaults(engine, settings, app)
  const value: RunsOn = {
    engine,
    model: draft.model ?? defaults.model,
    effort: draft.effort ?? defaults.thinking,
    mode: runMode(engine, draft.permissionMode ?? settings?.permissionMode ?? appMode)
  }
  const [opened] = useState(value)
  return { value, opened }
}

const withEngine = (draft: ScheduleDraft, engine: AgentEngine, value: RunsOn, opened: RunsOn): ScheduleDraft => ({
  ...draft,
  engine,
  model: undefined,
  effort: undefined,
  permissionMode: switchedMode(opened, value, engine)
})

const runsOnEngines = (s: State): AgentEngine[] => offeredEngines(s).filter((e) => capsOf(e).schedules)

const blockedState = (s: State, e: AgentEngine): EngineState | undefined => {
  const state = isExternalEngine(e) ? s.engineAuth[e]?.state : undefined
  return state && BLOCKING_STATES.has(state) ? state : undefined
}

const stateWord = (e: AgentEngine, state: EngineState): string => {
  if (state === 'signed-out' || state === 'rejected') return getT()('schedules.run.signedOutText')
  return (e === 'codex' ? STATUS_WORD[state] : isExternalEngine(e) ? engineStateWord(e, state) : state).toLowerCase()
}

interface BarProps {
  draft: ScheduleDraft
  value: RunsOn
  onDraft: (draft: ScheduleDraft) => void
}

interface ModelPillProps extends BarProps {
  opened: RunsOn
}

function EngineModels({ engine, heading, draft, value, opened, onDraft }: ModelPillProps & { engine: AgentEngine; heading: boolean }) {
  const models = useStore((s) => s.supportedModels)
  const Mark = ENGINE_MARK[engine]
  const listed = engineModels(models, engine)
  const shown = engine === value.engine && !listed.some((m) => m.value === value.model) ? [{ value: value.model }, ...listed] : listed
  const pick = (model: ModelId): void => onDraft({ ...(engine === value.engine ? draft : withEngine(draft, engine, value, opened)), model })
  return (
    <>
      {heading && (
        <div className="rin-g">
          <Mark className="em" aria-hidden="true" />
          {ENGINE_NAME[engine]}
        </div>
      )}
      {shown.map((m) => (
        <OptionRow key={m.value} on={engine === value.engine && m.value === value.model} onPick={() => pick(m.value)}>
          {modelShortLabel(m.value, models)}
        </OptionRow>
      ))}
    </>
  )
}

export function ModelPill({ draft, value, opened, onDraft }: ModelPillProps) {
  const t = useT()
  const models = useStore((s) => s.supportedModels)
  const engines = useStore(useShallow(runsOnEngines))
  const blocked = useStore((s) => blockedState(s, value.engine))
  const openSettings = useStore((s) => s.openSettings)
  const m = useMenuTrigger()
  const Mark = ENGINE_MARK[value.engine]
  const rungs = rungsFor(value.engine).filter((r) => !isWorkflowTier(r.value))
  const model = modelShortLabel(value.model, models)
  const tail = blocked ? stateWord(value.engine, blocked) : rungs.length ? effortPillLabel(value.effort, value.engine) : undefined
  const pick = (d: ScheduleDraft): void => {
    m.close()
    onDraft(d)
  }
  return (
    <>
      <button ref={m.trigger} type="button" className={`pill tf-model${blocked ? ' warn' : ''}`} data-tip={t('schedules.form.engineModel')} aria-haspopup="listbox" aria-expanded={!!m.pos} onClick={m.toggle}>
        <Mark className="em" aria-hidden="true" />
        <span>
          {model}
          {tail && (
            <>
              <FactDot />
              {tail}
            </>
          )}
        </span>
        <ChevMark />
      </button>
      {m.pos && (
        <PickMenu label={t('schedules.form.model')} pos={m.pos} onClose={m.close} trigger={m.trigger}>
          {blocked && (
            <button
              type="button"
              className="rin-fix"
              onClick={() => {
                m.close()
                openSettings(value.engine)
              }}
            >
              {blocked === 'signed-out' || blocked === 'rejected' ? t('schedules.fix.signIn') : t('schedules.form.engineSettings', { engine: ENGINE_NAME[value.engine] })}
            </button>
          )}
          {engines.map((e) => (
            <EngineModels key={e} engine={e} heading={engines.length > 1} draft={draft} value={value} opened={opened} onDraft={pick} />
          ))}
          {rungs.length > 0 && <div className="rin-g">{t('schedules.form.effort')}</div>}
          {rungs.map((r) => (
            <OptionRow key={r.value} on={r.value === value.effort} onPick={() => pick({ ...draft, effort: r.value as ThinkingMode })}>
              {r.label}
            </OptionRow>
          ))}
        </PickMenu>
      )}
    </>
  )
}

export function ModePill({ draft, value, onDraft }: BarProps) {
  const t = useT()
  const m = useMenuTrigger()
  const modes = modesFor(value.engine)
  const bypass = value.mode === 'bypass'
  const tip = t(bypass ? 'schedules.form.modeBypassTip' : 'schedules.form.modeTip')
  return (
    <>
      <button ref={m.trigger} type="button" className={`pill tf-mode${bypass ? ' warn' : ''}`} data-tip={tip} aria-haspopup="listbox" aria-expanded={!!m.pos} onClick={m.toggle}>
        {bypass ? <ShieldOff /> : <Shield />}
        {modeWord(t, value.mode, value.engine)}
        <ChevMark />
      </button>
      {m.pos && (
        <PickMenu label={t('schedules.form.permissions')} pos={m.pos} onClose={m.close} trigger={m.trigger}>
          {modes.map((x) => (
            <OptionRow
              key={x.value}
              on={x.value === value.mode}
              onPick={() => {
                m.close()
                onDraft({ ...draft, permissionMode: x.value })
              }}
            >
              {x.short}
            </OptionRow>
          ))}
        </PickMenu>
      )}
    </>
  )
}

export function FolderPill({ draft, onDraft }: Omit<BarProps, 'value'>) {
  const t = useT()
  const m = useMenuTrigger()
  if (draft.target.kind === 'session') return null
  const { kind, worktree } = draft.target
  const each = kind === 'new-session' ? 'yes' : 'no'
  const tip = t(worktree ? 'schedules.form.worktreeTip' : 'schedules.form.folderTip', { each })
  const pick = (on: boolean): void => {
    m.close()
    onDraft({ ...draft, target: { kind, worktree: on } })
  }
  return (
    <>
      <button ref={m.trigger} type="button" className="pill tf-folder" data-tip={tip} aria-haspopup="listbox" aria-expanded={!!m.pos} onClick={m.toggle}>
        {worktree && <GitBranch />}
        {t(worktree ? 'schedules.form.newWorktree' : 'schedules.form.projectFolder')}
        <ChevMark />
      </button>
      {m.pos && (
        <PickMenu label={t('schedules.form.folder')} pos={m.pos} onClose={m.close} trigger={m.trigger}>
          <OptionRow on={!worktree} onPick={() => pick(false)}>
            {t('schedules.form.projectFolder')}
          </OptionRow>
          <OptionRow on={worktree} onPick={() => pick(true)}>
            {t('schedules.form.newWorktreeOption', { each })}
          </OptionRow>
        </PickMenu>
      )}
    </>
  )
}

export function SessionFact({ sessionId }: { sessionId: string }) {
  const t = useT()
  const session = useStore((s) => s.sessions.find((x) => x.id === sessionId))
  const options = useStore((s) => s.effectiveOptions(sessionId))
  const models = useStore((s) => s.supportedModels)
  const engine = session ? sessionEngine(session) : 'claude'
  const Mark = ENGINE_MARK[engine]
  const mode = modeWord(t, options.permissionMode, engine)
  return (
    <span className="fact" data-tip={t('schedules.form.sessionOwn')}>
      <Mark className="em" aria-hidden="true" />
      <span>
        {modelShortLabel(options.model, models)}
        {mode && (
          <>
            <FactDot />
            {mode}
          </>
        )}
      </span>
    </span>
  )
}
