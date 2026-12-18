import { randomUUID } from 'node:crypto'
import { statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { asAgentSessionId, asSessionId, SCHEMA_VERSION, type Project, type Session } from '@shared/protocol'
import { importExternalSessions, importProjectSessions } from '../../../src/main/history/session-import'
import { TranscriptScanner } from '../../../src/main/history/transcript-scan'
import { latestOfEachLineage } from '../../../src/main/history/transcripts'
import type { DiscoveredSession, ExternalSession } from '../../../src/main/ports'
import { claudeLines, sandbox, type Sandbox } from './fixtures'

const derivedFrom = (own: string, sessions: Array<{ id: string; via: string }>): string =>
  JSON.stringify({ type: 'derived-from', v: 1, sessionId: own, sessions: sessions.map((s) => ({ type: 'claude_code_session', ...s })) })

describe('rewind lineage in Claude transcripts', () => {
  let sb: Sandbox
  beforeEach(() => {
    sb = sandbox()
  })
  afterEach(() => sb.cleanup())

  it('records only the transcripts this one was forked from', () => {
    const [a, b, own] = [randomUUID(), randomUUID(), randomUUID()]
    const file = join(sb.root, `${own}.jsonl`)
    const lines = [
      ...claudeLines('D:/w', own),
      derivedFrom(own, [{ id: a, via: 'compact' }, { id: a, via: 'fork' }]),
      derivedFrom(own, [{ id: a, via: 'fork' }, { id: b, via: 'compact' }, { id: b, via: 'fork' }, { id: own, via: 'fork' }])
    ]
    writeFileSync(file, lines.join('\n') + '\n')
    const info = new TranscriptScanner().info(file, statSync(file))
    expect(info.rewoundFrom).toEqual([a, b])
    expect(info.firstPrompt).toBe('Add a login page')
  })

  it('picks up a lineage line written after the title is already settled', () => {
    const [a, own] = [randomUUID(), randomUUID()]
    const file = join(sb.root, `${own}.jsonl`)
    writeFileSync(file, claudeLines('D:/w', own).join('\n') + '\n')
    const scanner = new TranscriptScanner()
    expect(scanner.info(file, statSync(file)).rewoundFrom).toEqual([])
    writeFileSync(file, [...claudeLines('D:/w', own), derivedFrom(own, [{ id: a, via: 'fork' }])].join('\n') + '\n')
    expect(scanner.info(file, statSync(file)).rewoundFrom).toEqual([a])
  })

  it('keeps only the newest transcript of each lineage', () => {
    const found = [
      found3('c', ['a', 'b']),
      found3('b', ['a']),
      found3('a'),
      found3('lonely')
    ]
    expect(latestOfEachLineage(found).map((s) => s.agentSessionId)).toEqual(['c', 'lonely'])
  })
})

function found3(id: string, supersedes?: string[]): DiscoveredSession {
  return { agentSessionId: id, title: 'Plan', lastActiveAt: 1, createdAt: 1, renamed: false, ...(supersedes && { supersedes }) }
}

const project: Project = { id: 'p1', name: 'w', path: 'D:/w' } as Project

function row(agent: string, lastActiveAt: number, extra: Partial<Session> = {}): Session {
  return {
    id: asSessionId(`row-${agent}`),
    projectId: project.id,
    projectPath: project.path,
    agentSessionId: asAgentSessionId(agent),
    title: 'Plan',
    status: 'idle',
    createdAt: 1,
    lastActiveAt,
    archived: false,
    schemaVersion: SCHEMA_VERSION,
    ...extra
  }
}

function ports(rows: Session[], discovered: DiscoveredSession[], external: ExternalSession[] = []) {
  const sessions = [...rows]
  const store = {
    listSessions: () => sessions,
    listAllSessions: () => sessions,
    isHidden: () => false,
    upsertSession: (s: Session) => {
      const i = sessions.findIndex((x) => x.id === s.id)
      if (i >= 0) sessions[i] = s
      else sessions.push(s)
    },
    deleteSession: (id: string) => {
      const i = sessions.findIndex((x) => x.id === id)
      if (i >= 0) sessions.splice(i, 1)
    }
  }
  const transcripts = { discoverSessions: () => discovered, discoverExternal: async () => external }
  return { sessions, ports: { sessionStore: store, transcripts } as never }
}

describe('folding rewound sessions already in the sidebar', () => {
  it('moves the newest old row onto the latest transcript and drops the rest', () => {
    const custom = row('b', 20, { customTitle: true, title: 'My plan' } as Partial<Session>)
    const { sessions, ports: p } = ports([row('a', 10), custom], [{ ...found3('c', ['a', 'b']), title: 'Plan', lastActiveAt: 30 }])
    expect(importProjectSessions(p, project)).toBe(true)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ id: 'row-b', agentSessionId: 'c', title: 'My plan', lastActiveAt: 30 })
  })

  it('drops old rows when the latest transcript already has its own row', () => {
    const { sessions, ports: p } = ports([row('a', 10), row('c', 30)], [{ ...found3('c', ['a']), lastActiveAt: 30 }])
    expect(importProjectSessions(p, project)).toBe(true)
    expect(sessions.map((s) => s.agentSessionId)).toEqual(['c'])
  })

  it('leaves a row alone while its turn is running', () => {
    const { sessions, ports: p } = ports([row('a', 10, { status: 'running' })], [{ ...found3('c', ['a']), lastActiveAt: 30 }])
    importProjectSessions(p, project)
    expect(sessions.map((s) => s.agentSessionId).sort()).toEqual(['a', 'c'])
  })

  it('is a no-op on the second pass', () => {
    const { ports: p } = ports([row('a', 10)], [{ ...found3('c', ['a']), lastActiveAt: 30 }])
    importProjectSessions(p, project)
    expect(importProjectSessions(p, project)).toBe(false)
  })
})

describe('Codex copies of Claude sessions', () => {
  const copy = (id: string): ExternalSession => ({ ...found3(id), engine: 'codex', copyOfClaude: true })

  it('never adds a copy and removes one that was added before', async () => {
    const { sessions, ports: p } = ports([row('codex:old-copy', 5, { engine: 'codex' })], [], [copy('codex:old-copy'), copy('codex:new-copy')])
    expect(await importExternalSessions(p, project, { mayStart: false })).toBe(true)
    expect(sessions).toHaveLength(0)
  })

  it('keeps real Codex threads', async () => {
    const real: ExternalSession = { ...found3('codex:real'), engine: 'codex' }
    const { sessions, ports: p } = ports([], [], [real, copy('codex:copy')])
    await importExternalSessions(p, project, { mayStart: false })
    expect(sessions.map((s) => s.agentSessionId)).toEqual(['codex:real'])
  })
})
