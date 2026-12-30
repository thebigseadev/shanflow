// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINES } from '@shared/engines'
import { DEFAULT_MODEL, modelLabelFromRaw, type AgentEngine, type ModelId } from '@shared/protocol'
import { useStore } from '../../store'
import { liveSignInCard } from '../../store/sign-in-state'
import { onTrust } from '../../store/slices/folder-trust'
import { DcRecord, DecisionCard } from './gates/DecisionCard'
import { EngineSaid, useRetry } from './SignInCard'
import { useThreadEngine, useThreadSession } from './thread-engine'
import type { MessageKey } from '@shared/i18n'
import { getT, useT } from '../../i18n'
import { Button } from '../controls'

type SwitchFailure = 'refusal' | 'model'

export function refusalTitle(message: string): string {
  const named = /^(?:API Error:\s*)?(.{1,40}?)\s+(?:can[’']t|cannot) respond/i.exec(message)?.[1]
  return named ? getT()('thread.fail.refusalNamed', { model: named }) : getT()('thread.fail.refusal')
}

const MODEL_GONE: Record<AgentEngine, MessageKey> = {
  claude: 'thread.fail.modelGone.claude',
  codex: 'thread.fail.modelGone.codex',
  antigravity: 'thread.fail.modelGone.antigravity'
}

export function otherModel(engine: AgentEngine, failure: SwitchFailure, current: ModelId): ModelId {
  if (engine !== 'claude') return ENGINES[engine].defaultModel
  if (failure === 'model') return DEFAULT_MODEL
  return /opus|default/.test(current) ? 'sonnet' : 'opus'
}

function modelName(engine: AgentEngine, model: ModelId): string {
  if (engine !== 'claude') return getT()('thread.fail.engineDefault', { name: ENGINES[engine].name })
  return model === DEFAULT_MODEL ? getT()('thread.fail.defaultModel') : modelLabelFromRaw(model)
}

export function ModelSwitchCard({ id, failure, message }: { id: string; failure: SwitchFailure; message: string }) {
  const t = useT()
  const sessionId = useThreadSession()
  const engine = useThreadEngine()
  const live = useStore((s) => liveSignInCard(s.threads[sessionId], undefined, failure) === id)
  const current = useStore((s) => s.effectiveOptions(sessionId).model)
  const setSessionOption = useStore((s) => s.setSessionOption)
  const retry = useRetry(sessionId)
  const title = failure === 'refusal' ? refusalTitle(message) : t(MODEL_GONE[engine])
  if (!live) return <DcRecord kind="stop">{title}</DcRecord>
  const other = otherModel(engine, failure, current)
  const switchTo = other !== current && retry
  return (
    <DecisionCard className="signin-card">
      <EngineSaid kind="stop" message={message}>
        {title}
      </EngineSaid>
      <div className="dc-acts">
        {switchTo && (
          <Button
            variant="primary"
            data-tip={t('thread.fail.switchTip')}
            onClick={() =>
              onTrust(useStore.getState().sessionTrusted(sessionId), () => {
                setSessionOption(sessionId, { model: other })
                retry()
              })
            }
          >
            {t('thread.fail.retryWith', { model: modelName(engine, other) })}
          </Button>
        )}
        {retry && (
          <Button variant={switchTo ? 'secondary' : 'primary'} tip={t('thread.fail.sendAgain')} onClick={retry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </DecisionCard>
  )
}

const ENGINE_ENDED: Record<AgentEngine, MessageKey> = {
  claude: 'thread.fail.ended.claude',
  codex: 'thread.fail.ended.codex',
  antigravity: 'thread.fail.ended.antigravity'
}

export function EngineFailureCard({ id, message }: { id: string; message: string }) {
  const t = useT()
  const sessionId = useThreadSession()
  const engine = useThreadEngine()
  const live = useStore((s) => liveSignInCard(s.threads[sessionId], undefined, 'engine') === id)
  const retry = useRetry(sessionId)
  const title = t(ENGINE_ENDED[engine])
  if (!live) return <DcRecord kind="closed">{title}</DcRecord>
  return (
    <DecisionCard className="signin-card">
      <EngineSaid kind="closed" message={message}>
        {title}
      </EngineSaid>
      {retry && (
        <div className="dc-acts">
          <Button variant="primary" data-tip={t('thread.fail.sendAgain')} onClick={retry}>
            {t('common.retry')}
          </Button>
        </div>
      )}
    </DecisionCard>
  )
}
