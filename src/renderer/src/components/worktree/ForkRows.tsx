// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import { useStore } from '../../store'
import { sessionEngineOf } from '../../store/context-window'
import type { WorktreeForkDraft } from '../../store/slices/worktree-fork-actions'
import { ENGINE_MARK } from '../icons'
import { Choice } from '../thread/gates/CardControls'
import { forkEngines } from './fork-engines'
import { useT } from '../../i18n'
import { NODE, withNodes } from '../../i18n/rich'

export interface ForkEngine {
  own: AgentEngine
  engines: AgentEngine[]
  picked: AgentEngine
  pick: (engine: AgentEngine) => void
}

export function useForkEngine(fork: WorktreeForkDraft | null): ForkEngine {
  const own = useStore((s) => sessionEngineOf(s, fork?.sessionId ?? null))
  const engines = useStore(useShallow((s) => forkEngines(s, own)))
  const [chosen, pick] = useState(fork?.engine)
  const picked = engines.find((e) => e === chosen) ?? engines[0] ?? own
  return { own, engines, picked, pick }
}

export function EngineRow({ own, engines, picked, pick }: ForkEngine) {
  const t = useT()
  if (engines.length < 2 && picked === own) return null
  return (
    <>
      <span className="k e">{t('chrome.wt.engine')}</span>
      <div className="dc-chs" role="radiogroup" aria-label={t('chrome.wt.engine')}>
        {engines.map((e) => {
          const Mark = ENGINE_MARK[e]
          return (
            <Choice key={e} on={e === picked} onPick={() => pick(e)}>
              <Mark className="em" />
              {ENGINE_NAME[e]}
            </Choice>
          )
        })}
      </div>
    </>
  )
}

export function CopiedLine({ fork: { sessionId, carry } }: { fork: WorktreeForkDraft }) {
  const t = useT()
  const folder = useStore((s) => {
    const session = s.sessions.find((x) => x.id === sessionId)
    return session?.enteredWorktree?.path.split(/[\\/]/).pop() ?? session?.worktree?.name
  })
  if (!carry) return null
  return (
    <p className="wf-carry">
      {withNodes(
        t('chrome.wt.copied', { count: carry, files: NODE[0], folder: folder ?? t('chrome.wt.projectFolder') }),
        <b>{t('chrome.wt.changedFiles', { count: carry })}</b>
      )}
    </p>
  )
}
