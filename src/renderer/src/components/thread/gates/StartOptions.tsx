// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine, PermissionMode, StartProposal, StartSetup } from '@shared/protocol'
import { capsOf, ENGINE_NAME, isExternalEngine } from '@shared/engines'
import { useStore } from '../../../store'
import { ENGINE_MARK } from '../../icons'
import { listedModel, modelShortLabel } from '../../lib/model-label'
import { effortPillLabel, isWorkflowTier, rungsFor } from '../../composer/effort-rungs'
import { engineModels } from '../../composer/engine-models'
import { modeWord } from '@shared/session-words'
import { modePicks } from '../../composer/mode-options'
import { Choice, Pick } from './CardControls'
import { WHY, useEngineDefaults } from './StartFacts'
import { engineBlock, startEngines, withEffort, withEngine, withModel } from './start-setup'
import { useT } from '../../../i18n'

interface RowProps {
  proposal: StartProposal
  setup: StartSetup
  onChange: (setup: StartSetup) => void
}

export function StartOptions({ id, ...row }: RowProps & { id?: string | undefined }) {
  const t = useT()
  return (
    <div className="dc-optblock" id={id} role="group" aria-label={t('thread.start.options')}>
      <EngineRow {...row} />
      <ModelRow {...row} />
      <FolderRow {...row} />
      <AccessRow {...row} />
    </div>
  )
}

function EngineRow({ proposal, setup, onChange }: RowProps) {
  const t = useT()
  const auths = useStore((s) => s.engineAuth)
  const limits = useStore((s) => s.engineLimits)
  const engines = useStore(useShallow((s) => startEngines(s.engineAuth, s.supportedModels)))
  const facts = (e: AgentEngine) => (isExternalEngine(e) ? { state: auths[e]?.state, reached: !!limits[e]?.reached } : { reached: false })
  const blocked = (e: AgentEngine) => (e === setup.engine ? undefined : engineBlock(e, proposal, facts(e)))
  return (
    <>
      <span className="dc-t">{t('thread.start.engine')}</span>
      <span className="dc-chs" role="radiogroup" aria-label={t('thread.start.engine')}>
        {engines.map((e) => {
          const Mark = ENGINE_MARK[e]
          const reason = blocked(e)
          return (
            <Choice
              key={e}
              on={e === setup.engine}
              disabled={!!reason}
              title={reason && t(WHY[reason], { engine: ENGINE_NAME[e] }).replace(/\.$/, '')}
              onPick={() => onChange(withEngine(proposal, setup, e))}
            >
              <Mark className="em" />
              {ENGINE_NAME[e]}
            </Choice>
          )
        })}
      </span>
    </>
  )
}

function ModelRow({ setup, onChange }: RowProps) {
  const t = useT()
  const models = useStore((s) => s.supportedModels)
  const defaults = useEngineDefaults(setup.engine)
  const modelOptions = engineModels(models, setup.engine).map((m) => ({ value: m.value, label: modelShortLabel(m.value, models) }))
  const effortOptions = rungsFor(setup.engine)
    .filter((r) => !isWorkflowTier(r.value))
    .map((r) => ({ value: r.value, label: r.label }))
  return (
    <>
      <span className="dc-t">{t('thread.start.model')}</span>
      <span className="dc-facts">
        <Pick
          label={t('thread.start.model')}
          value={setup.model ? listedModel(setup.model, models) : ''}
          options={[{ value: '', label: t('thread.start.default', { value: modelShortLabel(defaults.model, models) }) }, ...modelOptions]}
          onPick={(v) => onChange(withModel(setup, v))}
        />
        {effortOptions.length > 0 && (
          <Pick
            label={t('thread.start.effort')}
            value={setup.effort ?? ''}
            options={[{ value: '', label: t('thread.start.default', { value: effortPillLabel(defaults.effort, setup.engine) }) }, ...effortOptions]}
            onPick={(v) => onChange(withEffort(setup, v))}
          />
        )}
      </span>
    </>
  )
}

function FolderRow({ proposal, setup, onChange }: RowProps) {
  const t = useT()
  if (proposal.kind === 'review' || !proposal.worktreeBranch)
    return (
      <Locked label={t('thread.start.folder')} value={t('thread.start.thisFolder')}>
        {proposal.kind === 'review' && t('thread.start.reviewFolderHint')}
      </Locked>
    )
  return (
    <>
      <span className="dc-t">{t('thread.start.folder')}</span>
      <span className="dc-chs" role="radiogroup" aria-label={t('thread.start.folder')}>
        <Choice on={setup.folder === 'here'} onPick={() => onChange({ ...setup, folder: 'here' })}>
          {t('thread.start.thisFolder')}
        </Choice>
        <Choice on={setup.folder === 'worktree'} onPick={() => onChange({ ...setup, folder: 'worktree' })}>
          {t('thread.start.newWorktreeChoice')}
        </Choice>
      </span>
      <span className="dc-hint">{t(setup.folder === 'worktree' ? 'thread.start.newWorktreeHint' : 'thread.start.thisFolderHint')}</span>
    </>
  )
}

function AccessRow({ proposal, setup, onChange }: RowProps) {
  const t = useT()
  const readOnly = capsOf(setup.engine).keepsReadOnly
  if (proposal.kind === 'review')
    return (
      <Locked label={t('thread.start.access')} value={readOnly ? t('thread.start.readOnly') : modeWord(t, setup.mode, setup.engine)}>
        {t(readOnly ? 'thread.start.reviewAccessHint' : 'thread.start.reviewCanEdit')}
      </Locked>
    )
  return (
    <>
      <span className="dc-t">{t('thread.start.access')}</span>
      <span className="dc-facts">
        <Pick
          label={t('thread.start.access')}
          value={setup.mode}
          options={modePicks(setup.engine)}
          onPick={(v) => onChange({ ...setup, mode: v as PermissionMode })}
        />
      </span>
    </>
  )
}

function Locked({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <>
      <span className="dc-t">{label}</span>
      <span className="lock">{value}</span>
      {children && <span className="dc-hint">{children}</span>}
    </>
  )
}
