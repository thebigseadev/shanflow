import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { asProjectId, SCHEMA_VERSION, type AgentEvent, type HistoryCandidate, type Project } from '@shared/protocol'
import { HistorySync } from '../../../src/main/session/history-sync'
import { HistorySyncStore, type PersistedHistorySync } from '../../../src/main/store/history-sync-store'
import { scanHistoryCatalog } from '../../../src/main/history/history-catalog'
import { samePath } from '../../../src/main/platform/path-key'
import { makeFolder, sandbox, writeClaudeSession, type Sandbox } from './fixtures'

interface Harness {
  sync: HistorySync
  projects: Project[]
  events: AgentEvent[]
  state: HistorySyncStore
  added: string[]
  data: { historySync?: PersistedHistorySync }
}

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

function harness(opts: { failAdd?: string } = {}): Harness {
  const projects: Project[] = []
  const events: AgentEvent[] = []
  const added: string[] = []
  const data: { historySync?: PersistedHistorySync } = {}
  const state = new HistorySyncStore({ data: data as never, flush: () => {} })
  const sync = new HistorySync({
    state,
    projects: { listProjects: () => projects },
    scan: (o) =>
      scanHistoryCatalog({
        claudeProjectsRoot: join(sb.claudeHome, 'projects'),
        codexSessionsRoot: join(sb.codexHome, 'sessions'),
        ...o
      }),
    add: (path) => {
      if (opts.failAdd && samePath(path, opts.failAdd)) throw new Error('disk on fire')
      const existing = projects.find((p) => samePath(p.path, path))
      if (existing) return existing
      const p: Project = { id: asProjectId(randomUUID()), name: path, path, addedAt: 0, schemaVersion: SCHEMA_VERSION } as Project
      projects.push(p)
      added.push(path)
      return p
    },
    emit: (e) => events.push(e)
  })
  return { sync, projects, events, state, added, data }
}

const paths = (c: HistoryCandidate[]): string[] => c.map((x) => x.path)

describe('HistorySync', () => {
  it('S1 offers new folders on first run without adding them', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    const check = await h.sync.check()
    expect(check.mode).toBe('unset')
    expect(check.mode === 'unset' && paths(check.candidates)).toEqual([a])
    expect(h.projects).toHaveLength(0)
  })

  it('S2 offers nothing when every folder is already a project', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    await h.sync.apply([a], 'off')
    h.state.setMode('unset')
    const check = await h.sync.check()
    expect(check.mode === 'unset' && check.candidates).toEqual([])
  })

  it('S3 apply adds the chosen folders, saves the mode and tells the app', async () => {
    const a = makeFolder(sb, 'a')
    const b = makeFolder(sb, 'b')
    writeClaudeSession(sb, a)
    writeClaudeSession(sb, b)
    const h = harness()
    const res = await h.sync.apply([a], 'auto')
    expect(res).toEqual({ added: 1 })
    expect(h.added).toEqual([a])
    expect(h.state.mode()).toBe('auto')
    expect(h.events).toEqual([{ type: 'projects.synced', projectIds: [h.projects[0]!.id] }])
  })

  it('S4 apply is idempotent', async () => {
    const a = makeFolder(sb, 'a')
    const h = harness()
    await h.sync.apply([a], 'auto')
    const again = await h.sync.apply([a], 'auto')
    expect(again).toEqual({ added: 0 })
    expect(h.projects).toHaveLength(1)
    expect(h.events).toHaveLength(1)
  })

  it('S5 auto mode adds folders found since the last run', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    await h.sync.apply([a], 'auto')
    const b = makeFolder(sb, 'b')
    writeClaudeSession(sb, b)
    expect(await h.sync.check()).toEqual({ mode: 'auto', added: 1 })
    expect(h.added).toEqual([a, b])
  })

  it('S6 off mode neither scans nor adds', async () => {
    writeClaudeSession(sb, makeFolder(sb, 'a'))
    const h = harness()
    h.state.setMode('off')
    expect(await h.sync.check()).toEqual({ mode: 'off' })
    expect(h.projects).toHaveLength(0)
    expect(h.events).toHaveLength(0)
  })

  it('S7 a removed project is not added back automatically', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    await h.sync.apply([a], 'auto')
    h.projects.length = 0
    h.sync.projectRemoved(a)
    expect(await h.sync.check()).toEqual({ mode: 'auto', added: 0 })
    h.sync.noticeFolder(a)
    await h.sync.idle()
    expect(h.projects).toHaveLength(0)
  })

  it('S7b a project left unticked in the offer is not added back automatically', async () => {
    const a = makeFolder(sb, 'a')
    const b = makeFolder(sb, 'b')
    writeClaudeSession(sb, a)
    writeClaudeSession(sb, b)
    const h = harness()
    await h.sync.apply([a], 'auto', [b])
    expect(await h.sync.check()).toEqual({ mode: 'auto', added: 0 })
    h.sync.noticeFolder(b)
    await h.sync.idle()
    expect(h.added).toEqual([a])
    await h.sync.apply([b], 'auto')
    expect(h.added).toEqual([a, b])
  })

  it('S8 rejects more than 500 paths or relative paths', async () => {
    const h = harness()
    const many = Array.from({ length: 501 }, (_, i) => join(sb.work, `p${i}`))
    await expect(h.sync.apply(many, 'auto')).rejects.toThrow()
    await expect(h.sync.apply(['relative/path'], 'auto')).rejects.toThrow()
    await expect(h.sync.apply([join(sb.work, 'x')], 'maybe' as never)).rejects.toThrow()
    expect(h.state.mode()).toBe('unset')
  })

  it('S9 skips paths that do not exist and keeps the rest', async () => {
    const a = makeFolder(sb, 'a')
    const gone = makeFolder(sb, 'gone')
    rmSync(gone, { recursive: true })
    const h = harness()
    expect(await h.sync.apply([gone, a], 'auto')).toEqual({ added: 1 })
    expect(h.added).toEqual([a])
  })

  it('S10 one failing folder does not stop the others', async () => {
    const a = makeFolder(sb, 'a')
    const b = makeFolder(sb, 'b')
    const h = harness({ failAdd: a })
    expect(await h.sync.apply([a, b], 'auto')).toEqual({ added: 1 })
    expect(h.added).toEqual([b])
  })

  it('choosing a dismissed folder again un-dismisses it', async () => {
    const a = makeFolder(sb, 'a')
    const h = harness()
    h.sync.projectRemoved(a)
    expect(h.state.dismissed()).toEqual([a])
    await h.sync.apply([a], 'auto')
    expect(h.state.dismissed()).toEqual([])
  })

  it('scan lists dismissed folders again so they can be picked', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    h.sync.projectRemoved(a)
    expect(paths(await h.sync.scan())).toEqual([a])
  })

  it('I3 a new folder seen by the watcher is added in auto mode only', async () => {
    const a = makeFolder(sb, 'a')
    const h = harness()
    h.sync.noticeFolder(a)
    await h.sync.idle()
    expect(h.projects).toHaveLength(0)
    h.state.setMode('auto')
    h.sync.noticeFolder(a)
    h.sync.noticeFolder(a)
    await h.sync.idle()
    expect(h.added).toEqual([a])
  })

  it('concurrent checks do not add a folder twice', async () => {
    const a = makeFolder(sb, 'a')
    writeClaudeSession(sb, a)
    const h = harness()
    h.state.setMode('auto')
    await Promise.all([h.sync.check(), h.sync.check(), h.sync.check()])
    expect(h.added).toEqual([a])
  })
})
