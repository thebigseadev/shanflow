// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import { capsOf } from '@shared/engines'
import type { AgentEngine, PermissionMode } from '@shared/protocol'
import { Shield, ShieldOff, Check, Lock } from '../icons'
import { ModelEffortPills } from './ModelEffortPills'
import { pillEngine, pillMode } from './engine-models'
import { NEXT_TURN, appliesNextTurn, currentMode, modesFor } from './mode-options'
import { networkTitleSuffix, shownNetwork } from './network-options'
import { useDropdown } from './useDropdown'
import { useOptionCascade } from './useOptionCascade'
import { usePillMenu } from './usePillMenu'
import type { PillMenu } from './pill-menu'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'

const log = trace('composer')

function ReviewPill({ engine }: { engine: AgentEngine }) {
  const t = useT()
  const readOnly = capsOf(engine).keepsReadOnly
  return (
    <button
      type="button"
      className="pill locked"
      aria-disabled="true"
      data-tip={t(readOnly ? 'composer.mode.reviewLock' : 'thread.start.reviewCanEdit')}
    >
      <Lock />
      {t(readOnly ? 'composer.mode.readOnly' : 'composer.mode.default.short')}
    </button>
  )
}

export function ControlPills({
  pillMenu,
  setPillMenu
}: {
  pillMenu: PillMenu
  setPillMenu: (fn: (m: PillMenu) => PillMenu) => void
}) {
  const t = useT()
  const engine = useStore(pillEngine)
  const current = currentMode(engine, useStore(pillMode))
  const mode = current.value
  const running = useStore((s) => turnRunning(s, s.activeId))
  const review = useStore((s) => s.sessions.find((x) => x.id === s.activeId)?.readOnly === 'review')
  const network = useStore(shownNetwork)
  const modes = modesFor(engine)
  const { setOption, scope } = useOptionCascade()

  const setMode = (permissionMode: PermissionMode) => {
    setPillMenu(() => null)
    if (permissionMode === mode) return
    log('permission-mode', { value: permissionMode, scope: scope() })
    setOption({ permissionMode })
  }

  const allNext = running && modes.every((m) => m.value === mode || appliesNextTurn(engine, mode, m.value))
  const { triggerRef: permRef, style: permStyle } = useDropdown(pillMenu === 'perm', 380)
  const { menuRef, onKeyDown, onTrigger } = usePillMenu(pillMenu === 'perm' && !!permStyle, () => setPillMenu(() => null))

  if (review)
    return (
      <>
        <ModelEffortPills pillMenu={pillMenu} setPillMenu={setPillMenu} />
        <ReviewPill engine={engine} />
      </>
    )

  return (
    <>
      <ModelEffortPills pillMenu={pillMenu} setPillMenu={setPillMenu} />

      <div className="pill-wrapper">
        <button
          ref={permRef}
          type="button"
          className={`pill permission-mode${mode === 'bypass' ? ' bypass' : ''}`}
          data-tip={t('composer.mode.pillTip', { suffix: networkTitleSuffix(engine, mode, network) })}
          aria-label={t('composer.mode.pillLabel', { mode: current.label })}
          aria-haspopup="menu"
          aria-expanded={pillMenu === 'perm'}
          onClick={(e) => {
            onTrigger(e)
            setPillMenu((m) => (m === 'perm' ? null : 'perm'))
          }}
        >
          {mode === 'bypass' ? <ShieldOff /> : <Shield />}
          {current.short}
        </button>
        {pillMenu === 'perm' &&
          permStyle &&
          createPortal(
            <div
              ref={menuRef}
              className="pill-dropdown perm-dropdown"
              role="menu"
              aria-label={t('composer.mode.title')}
              style={permStyle}
              onKeyDown={onKeyDown}
            >
              {modes.map((m) => {
                const marker = !allNext && running && appliesNextTurn(engine, mode, m.value) ? NEXT_TURN : m.marker
                return (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={m.value === mode}
                    key={m.value}
                    className={`perm-option${m.value === mode ? ' selected' : ''}`}
                    onClick={() => setMode(m.value)}
                  >
                    <span className="perm-text">
                      <span className="perm-name">
                        {m.short}
                        {m.value === mode && <Check className="tick" />}
                      </span>
                      <span className={`perm-desc${m.danger ? ' risk' : ''}`}>{m.desc}</span>
                    </span>
                    {marker && (
                      <span className="perm-marker" data-tip={marker.tip}>
                        {marker.label}
                      </span>
                    )}
                  </button>
                )
              })}
              {allNext && (
                <>
                  <div className="dropdown-sep" />
                  <div className="dropdown-h dropdown-foot">{NEXT_TURN.tip}</div>
                </>
              )}
            </div>,
            document.body
          )}
      </div>

    </>
  )
}
