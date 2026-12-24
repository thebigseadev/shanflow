// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import { enginesMixed } from '@shared/codex'
import { useStore } from '../../store'
import { lastKnownAuth } from '../../store/engine-ready'
import { childrenOf } from '../../store/nesting'
import { pinnedSessions } from '../../store/pins'
import { SessionFamily } from './SessionFamily'
import { useOwnSessions } from './useOwnSessions'
import { usePinDnD } from './usePinDnD'
import { useT } from '../../i18n'

const NO_KIDS: readonly Session[] = []

export function PinnedList({ q }: { q: string }) {
  const sessions = useOwnSessions()
  const projects = useStore((s) => s.projects)
  const workspaceId = useStore((s) => s.activeWorkspaceId)
  const activeId = useStore((s) => s.activeId)
  const nestFolded = useStore((s) => s.nestFolded)
  const mixed = useStore((s) => enginesMixed(lastKnownAuth(s)))
  const { rowDnd, dropClassOf } = usePinDnD()
  const t = useT()

  const families = pinnedSessions(sessions, projects, workspaceId).map((pin) => ({ session: pin, kids: childrenOf(sessions, pin.id) }))
  const matches = families
    .flatMap(({ session, kids }) => [session, ...kids])
    .filter((s) => s.title.toLowerCase().includes(q))
    .map((session) => ({ session, kids: NO_KIDS }))
  const rows = q ? matches : families
  if (rows.length === 0) return null

  return (
    <>
      <div className="sb-label pins-label">
        <span className="sb-ws">{t('chrome.sidebar.pinned')}</span>
      </div>
      <div className="pins" role="tree" aria-label={t('chrome.sidebar.pinned')}>
        {rows.map(({ session, kids }) => (
          <SessionFamily
            key={session.id}
            session={session}
            kids={kids}
            dnd={rowDnd}
            dropClass={dropClassOf(session.id)}
            level={1}
            mixed={mixed}
            activeId={activeId === session.id || kids.some((k) => k.id === activeId) ? activeId : null}
            folded={!!nestFolded[session.id]}
            project={projects.find((p) => p.id === session.projectId)?.name}
          />
        ))}
      </div>
    </>
  )
}
