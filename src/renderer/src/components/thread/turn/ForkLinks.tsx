// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
// Under a session that was forked into another engine: where each fork went
// and when it last moved, so the original knows its work continued elsewhere.
import { useShallow } from 'zustand/react/shallow'
import { forksOf } from '@shared/fork-report'
import { sessionEngine } from '@shared/engines'
import { useStore } from '../../../store'
import { ENGINE_MARK } from '../../icons'
import { relAgo } from '../../lib/rel-time'
import { useT } from '../../../i18n'

export function ForkLinks({ sessionId }: { sessionId: string }) {
  const t = useT()
  const forks = useStore(useShallow((s) => forksOf(s.sessions, sessionId)))
  const openSession = useStore((s) => s.openSession)
  if (!forks.length) return null
  return (
    <div className="fork-links" role="navigation" aria-label={t('thread.forkLinks.title')}>
      <span className="fl-t">{t('thread.forkLinks.title')}</span>
      {forks.map((f) => {
        const engine = sessionEngine(f)
        const Mark = ENGINE_MARK[engine]
        return (
          <button key={f.id} type="button" className="fl-item" onClick={() => void openSession(f.id)}>
            <Mark className={`eng-mark ${engine}`} aria-hidden="true" />
            <span className="fl-name">{f.title}</span>
            <span className="fl-when">{t('thread.forkLinks.active', { ago: relAgo(f.lastActiveAt) })}</span>
          </button>
        )
      })}
    </div>
  )
}
