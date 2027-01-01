// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../store'
import type { State } from '../../store/types'
import { sessionById, sessionTitled } from '../../store/session-index'
import { activateProps } from '../lib/activate'
import { useT } from '../../i18n'

export interface NamedSession {
  id?: string | undefined
  title: string
}

interface Found {
  name: string
  openId?: string
  gone?: 'archived' | 'deleted'
}

function find({ sessions, archivedSessions }: State, { id, title }: NamedSession): Found {
  if (id === undefined) {
    const only = sessionTitled(archivedSessions, title) === undefined ? sessionTitled(sessions, title) : null
    return only ? { name: title, openId: only.id } : { name: title }
  }
  const listed = sessionById(sessions, id)
  if (listed) return { name: listed.title, openId: id }
  return { name: title, gone: sessionById(archivedSessions, id) ? 'archived' : 'deleted' }
}

const useFound = (of: NamedSession): Found => useStore(useShallow((s) => find(s, of)))

export function SessionLink(of: NamedSession) {
  const { name, openId } = useFound(of)
  const openSession = useStore((s) => s.openSession)
  const t = useT()
  if (openId === undefined) return <span className="sess-name">{name}</span>
  return (
    <span className="sess-name act-openable" data-tip={t('thread.nest.open', { name })} {...activateProps(() => void openSession(openId), 'button')}>
      {name}
    </span>
  )
}

export function SessionGone(of: NamedSession) {
  const { gone } = useFound(of)
  const t = useT()
  if (!gone) return null
  return <span className={`sess-gone ${gone}`}>{` ${t(gone === 'archived' ? 'thread.nest.archived' : 'thread.nest.deleted')}`}</span>
}

export function SessionName(of: NamedSession) {
  const { gone } = useFound(of)
  if (!gone) return <SessionLink {...of} />
  return (
    <span className="sess-lost">
      <SessionLink {...of} />
      <SessionGone {...of} />
    </span>
  )
}
