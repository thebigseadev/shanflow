// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Project } from '@shared/protocol'

type Loose = Record<string, unknown>

const imported: Project[] = [
  { id: 'p1', name: 'alpha', path: 'D:\\work\\alpha', addedAt: 1 } as Project,
  { id: 'p2', name: 'beta', path: 'D:\\work\\beta', addedAt: 2 } as Project
]

let handler: (set: (fn: Loose | ((s: Loose) => Loose)) => void, get: () => Loose, e: Loose) => void

beforeAll(async () => {
  vi.stubGlobal('window', { api: { listProjects: async () => imported }, addEventListener: () => undefined })
  const mod = await import('../../../src/renderer/src/store/slices/history-sync')
  handler = mod.historySyncEvents['projects.synced'] as unknown as typeof handler
})

function harness(initial: Loose): { state: Loose; refreshed: () => number } {
  let refreshes = 0
  const state: Loose = { ...initial, refreshSessions: () => void refreshes++ }
  const set = (fn: Loose | ((s: Loose) => Loose)): void => {
    Object.assign(state, typeof fn === 'function' ? fn(state) : fn)
  }
  handler(set, () => state, { type: 'projects.synced', projectIds: ['p1', 'p2'] })
  return { state, refreshed: () => refreshes }
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('projects.synced on a fresh install (E1)', () => {
  it('leaves first-run mode so the sidebar shows the imported projects', async () => {
    const { state, refreshed } = harness({
      projects: [],
      expanded: {},
      scanning: {},
      selectedProjectId: null,
      view: 'new',
      firstRun: true,
      playgroundPicked: true
    })
    await settle()
    expect(state['projects']).toEqual(imported)
    expect(state['firstRun']).toBe(false)
    expect(state['playgroundPicked']).toBe(false)
    expect(state['selectedProjectId']).toBe('p1')
    expect(refreshed()).toBe(1)
  })

  it('keeps the current selection and view when the user is already working', async () => {
    const { state } = harness({
      projects: [],
      expanded: {},
      scanning: {},
      selectedProjectId: 'p0',
      view: 'session',
      firstRun: false,
      playgroundPicked: false
    })
    await settle()
    expect(state['selectedProjectId']).toBe('p0')
    expect(state['view']).toBe('session')
    expect(state['firstRun']).toBe(false)
  })
})
