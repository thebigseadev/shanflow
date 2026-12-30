// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { capsOf, modelEngine } from '@shared/engines'
import { askMode } from '@shared/modes'
import type { Translator } from '@shared/i18n'
import type { AgentEngine, PermissionMode, Session, SessionOptions, SupportedModel } from '@shared/protocol'
import { parseProviderModel } from '@shared/providers'
import { effortLineKey, listedModel, MODE_ORDER, modeLineKey, modelWord, modeNameKey, noEffort, rungOnLadder } from '@shared/session-words'
import type { ModelChoice, SessionChoices } from './wire'

type Current = Pick<SessionOptions, 'model' | 'thinking' | 'permissionMode'> & { readOnly?: Session['readOnly'] | undefined }

export function phoneMay(engine: AgentEngine, { readOnly }: Pick<Current, 'readOnly'>, to: PermissionMode): boolean {
  return readOnly !== 'review' && (to === askMode(engine) || (to === 'plan' && capsOf(engine).modes.includes(to)))
}

export function choicesFor(engine: AgentEngine, current: Current, models: SupportedModel[], t: Translator['t']): SessionChoices {
  const provider = parseProviderModel(current.model).provider
  const own = models.filter(
    (m) =>
      modelEngine(m.value) === engine &&
      listedModel(m.value, models) === m.value &&
      (engine !== 'claude' || parseProviderModel(m.value).provider === provider)
  )
  const modes = capsOf(engine).modes
  return {
    model: current.model,
    ...(noEffort(current.model, models) ? {} : { effort: rungOnLadder(current.thinking, engine) }),
    mode: current.permissionMode,
    models: own.map(
      (m): ModelChoice => ({
        id: m.value,
        label: modelWord(t, m.value, models),
        ...(m.older ? { older: true } : {}),
        ...(m.supportsEffort ? {} : { noEffort: true })
      })
    ),
    efforts: capsOf(engine).efforts.map((id) => ({ id, label: t(`composer.effort.${id}.label`), line: t(effortLineKey(id, engine)) })),
    modes: MODE_ORDER.filter((m) => modes.includes(m)).map((id) => ({
      id,
      label: t(modeNameKey(engine, id, 'label')),
      line: t(modeLineKey(engine, id)),
      phoneMay: phoneMay(engine, current, id)
    }))
  }
}
