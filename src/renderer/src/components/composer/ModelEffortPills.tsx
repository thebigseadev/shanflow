// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import { onTrust } from '../../store/slices/folder-trust'
import type { AgentEngine, ModelId, SupportedModel } from '@shared/protocol'
import { ENGINE_NAME, isExternalEngine } from '@shared/engines'
import { Check } from '../icons'
import { listedModel, modelShortLabel } from '../lib/model-label'
import { fmtBurn } from '../lib/burn'
import { useDropdown } from './useDropdown'
import { usePillMenu } from './usePillMenu'
import { useOptionCascade } from './useOptionCascade'
import { EffortPill } from './EffortPill'
import { rungsFor } from './effort-rungs'
import { newEngineView, modelWindowLabel, optionPatch, pillEngine, pillModel, scopeModels, upSwitchBurns } from './engine-models'
import type { PillMenu } from './pill-menu'
import { trace } from '../lib/trace'
import { keyNameTip } from '../lib/chords'
import { FastMark, FastSwitch } from './FastSwitch'
import { OutputStyleMenu } from './OutputStyleMenu'
import { CodeReviewMenu } from './CodeReviewMenu'
import { useT } from '../../i18n'
import { richFormat } from '../../i18n/rich'

export { modelWindowLabel, scopeModels }

const log = trace('composer')

type EmptyRowProps = { engine: AgentEngine; scoped: number; total: number; closeMenu: () => void }

function EngineEmptyRow({ engine, scoped, total, closeMenu }: EmptyRowProps) {
  const openSettings = useStore((s) => s.openSettings)
  const t = useT()
  if (!isExternalEngine(engine) || scoped > 0 || total === 0) return null
  const open = (): void => {
    closeMenu()
    openSettings(engine)
  }
  return (
    <button type="button" role="menuitem" className="model-option model-empty" onClick={open}>
      {t('composer.model.noneFor', { engine: ENGINE_NAME[engine] })}
    </button>
  )
}

function ModelPill({
  pillMenu,
  setPillMenu
}: {
  pillMenu: PillMenu
  setPillMenu: (fn: (m: PillMenu) => PillMenu) => void
}) {
  const t = useT()
  const supportedModels = useStore((s) => s.supportedModels)
  const ensureSupportedModels = useStore((s) => s.ensureSupportedModels)
  const recheckClaudeModels = useStore((s) => s.recheckClaudeModels)
  const model = listedModel(useStore(pillModel), supportedModels)
  const newEngine = useStore(newEngineView)
  const engine = useStore(pillEngine)
  const running = useStore((s) => turnRunning(s, s.activeId))
  const contextTokens = useStore((s) =>
    s.activeId ? (s.usage[s.activeId]?.contextTokens ?? 0) : 0
  )
  const { setOption, scope } = useOptionCascade()
  const [armed, setArmed] = useState<ModelId | null>(null)
  const [showOlder, setShowOlder] = useState(false)

  const open = pillMenu === 'model'
  useEffect(() => {
    if (!open) {
      setArmed(null)
      setShowOlder(false)
      return
    }
    ensureSupportedModels()
    if (engine === 'claude') void recheckClaudeModels('outdated')
  }, [open])

  const setModel = (m: ModelId) => {
    log('model', { value: m, scope: newEngine ? `new-${newEngine}` : scope() })
    setOption(optionPatch(useStore.getState(), 'model', m))
  }

  const offerFires = (to: ModelId) => upSwitchBurns(engine, model, to, contextTokens)
  const pick = (m: ModelId) => {
    if (m === model) {
      setPillMenu(() => null)
      return
    }
    if (offerFires(m) && armed !== m) {
      setArmed(m)
      return
    }
    setModel(m)
    setPillMenu(() => null)
  }

  const { triggerRef, style } = useDropdown(open, 300)
  const { menuRef, onKeyDown, onTrigger } = usePillMenu(open && !!style, () => setPillMenu(() => null))

  const scoped = scopeModels(supportedModels, engine)
  const current = scoped.filter((m) => !m.older)
  const legacy = scoped.filter((m) => m.older)
  const selectedIsLegacy = legacy.some((m) => m.value === model)
  const olderOpen = showOlder || selectedIsLegacy

  const renderRow = (m: SupportedModel) => {
    const title = modelShortLabel(m.value, supportedModels)
    const isCurrent = m.value === model
    return (
      <div key={m.value}>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={isCurrent}
          className={`model-option${isCurrent ? ' selected' : ''}`}
          onClick={() => pick(m.value)}
          data-tip={m.description}
        >
          <span className="model-name">{title}</span>
          {isCurrent && <Check className="tick" />}
          <span className="model-win">{modelWindowLabel(m)}</span>
        </button>
        {armed === m.value && (
          <div className="switch-offer" role="note">
            <span className="msg">
              {richFormat((mk) => t('composer.model.switchOffer', { model: title, ...mk }), {
                burn: <b>{t('composer.burn.tokens', { count: contextTokens, tokens: fmtBurn(contextTokens) })}</b>
              })}
            </span>
            <div className="offer-acts">
              <button
                type="button"
                className="offer-act"
                disabled={running}
                data-tip={running ? t('composer.model.turnRunning') : undefined}
                onClick={() => {
                  log('model', { value: m.value, compactFirst: true })
                  setPillMenu(() => null)
                  const { activeId, compact, sessionTrusted } = useStore.getState()
                  onTrust(sessionTrusted(activeId!), async () => {
                    await compact(activeId!)
                    setModel(m.value)
                  })
                }}
              >
                {t('composer.model.compactSwitch')}
              </button>
              <button
                type="button"
                className="offer-act"
                autoFocus
                onClick={() => {
                  setModel(m.value)
                  setPillMenu(() => null)
                }}
                {...keyNameTip(t('composer.model.switchNow'), { key: 'Enter' })}
              >
                {t('composer.model.switchNow')}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="pill-wrapper">
      <button
        ref={triggerRef}
        type="button"
        className="pill model"
        data-tip={t('composer.model.title')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          onTrigger(e)
          setPillMenu((m) => (m === 'model' ? null : 'model'))
        }}
      >
        {modelShortLabel(model, supportedModels)}
        <FastMark />
      </button>
      {open &&
        style &&
        createPortal(
          <div
            ref={menuRef}
            className="pill-dropdown model-dropdown"
            role="menu"
            aria-label={t('composer.model.title')}
            style={style}
            onKeyDown={onKeyDown}
          >
            {supportedModels.length === 0 && (
              <div className="model-empty">{t('composer.model.loading')}</div>
            )}
            <EngineEmptyRow
              engine={engine}
              scoped={scoped.length}
              total={supportedModels.length}
              closeMenu={() => setPillMenu(() => null)}
            />
            {current.map(renderRow)}
            {legacy.length > 0 && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={`older-toggle${olderOpen ? ' open' : ''}`}
                  aria-expanded={olderOpen}
                  disabled={selectedIsLegacy}
                  data-tip={selectedIsLegacy ? t('composer.model.usesOlder') : undefined}
                  onClick={() => setShowOlder((v) => !v)}
                >
                  {t('composer.model.older')}
                  <span className="older-cv" aria-hidden="true">
                    ▸
                  </span>
                </button>
                {olderOpen && legacy.map(renderRow)}
              </>
            )}
            <FastSwitch />
          </div>,
          document.body
        )}
      <OutputStyleMenu open={pillMenu === 'style'} anchor={triggerRef} close={() => setPillMenu(() => null)} />
      <CodeReviewMenu open={pillMenu === 'review'} anchor={triggerRef} close={() => setPillMenu(() => null)} />
    </div>
  )
}

export function ModelEffortPills({
  pillMenu,
  setPillMenu
}: {
  pillMenu: PillMenu
  setPillMenu: (fn: (m: PillMenu) => PillMenu) => void
}) {
  const engine = useStore(pillEngine)
  return (
    <span className="pill-grp">
      <ModelPill pillMenu={pillMenu} setPillMenu={setPillMenu} />
      {rungsFor(engine).length > 0 && <EffortPill pillMenu={pillMenu} setPillMenu={setPillMenu} />}
    </span>
  )
}
