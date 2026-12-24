// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME, carryTargets } from '@shared/engines'
import { useStore } from '../../../store'
import { ENGINE_MARK, Fork } from '../../icons'
import { RailMenu, type MenuPos } from '../../sidebar/RailMenu'
import { engineAvailable } from '../../composer/engine-models'
import { NewWorktreeRow } from '../../worktree/ForkToWorktreeItem'
import { useThreadEngine, useThreadSession } from '../thread-engine'
import { trace } from '../../lib/trace'
import { useT } from '../../../i18n'

const log = trace('thread')

function ForkRow({ engine, onPick }: { engine: AgentEngine; onPick: () => void }) {
  const Mark = ENGINE_MARK[engine]
  return (
    <button onClick={onPick}>
      <Mark className={`eng-mark ${engine}`} aria-hidden="true" />
      {ENGINE_NAME[engine]}
    </button>
  )
}

export function ForkButton({
  before,
  anchorId,
  label,
  tip
}: {
  before: string | null
  anchorId: string
  label?: string | undefined
  tip?: string | undefined
}) {
  const t = useT()
  const engine = useThreadEngine()
  const sessionId = useThreadSession()
  const targets = useStore(useShallow((s) => carryTargets(engine).filter((e) => engineAvailable(s, e))))
  const choose = targets.length > 0
  const forkBefore = useStore((s) => s.forkBefore)
  const forking = useStore((s) => s.forking)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const btn = useRef<HTMLButtonElement>(null)

  const fork = (to: AgentEngine): void => {
    setMenu(null)
    log('fork-from', { anchorId, engine: to })
    void forkBefore(sessionId, before, to === engine ? undefined : to)
  }
  const open = (): void => {
    const r = btn.current!.getBoundingClientRect()
    setMenu({ x: r.left, y: r.bottom, fromKeyboard: true })
  }

  return (
    <>
      <button
        ref={btn}
        className={menu ? 'tail-act is-open' : 'tail-act'}
        aria-label={label ?? t('thread.fork.label')}
        data-tip={tip ?? t('thread.fork.tip')}
        aria-haspopup={choose ? 'menu' : undefined}
        aria-expanded={choose ? !!menu : undefined}
        disabled={forking}
        onClick={() => (!choose ? fork(engine) : menu ? setMenu(null) : open())}
      >
        <Fork />
      </button>
      {menu && (
        <RailMenu pos={menu} onClose={() => setMenu(null)} className="ctx-menu fork-pick" alsoInside={[btn]}>
          {[engine, ...targets].map((e) => (
            <ForkRow key={e} engine={e} onPick={() => fork(e)} />
          ))}
          <NewWorktreeRow sessionId={sessionId} before={before} onClose={() => setMenu(null)} />
        </RailMenu>
      )}
    </>
  )
}
