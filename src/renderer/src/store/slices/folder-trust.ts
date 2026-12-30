// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FolderTrustAsk } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'

const log = trace('store')
const asking = new Set<string>()

type Trusted = true | Promise<boolean>

type FolderQuestion = Omit<FolderTrustAsk, 'id'>

export interface FolderTrustSlice {
  folderAsk: (FolderQuestion & { answer: (trust: boolean) => void }) | null
  askFolderTrust(question: FolderQuestion): Promise<boolean>
  projectTrusted(projectId: string): Trusted
  sessionTrusted(sessionId: string): Trusted
}

export function onTrust(trusted: Trusted, run: () => void): void {
  if (trusted === true) run()
  else void trusted.then((yes) => yes && run())
}

export async function answered(get: StoreGet, ask: FolderTrustAsk): Promise<boolean> {
  const yes = await get().askFolderTrust(ask)
  await window.api.answerFolderTrust(ask.id, yes)
  return yes
}

async function askProject(set: StoreSet, get: StoreGet, projectId: string): Promise<boolean> {
  if (asking.has(projectId)) return false
  asking.add(projectId)
  try {
    const ask = await window.api.askProjectTrust(projectId)
    if (ask && !(await answered(get, ask))) return false
    set({ projects: await window.api.listProjects() })
    return true
  } catch (err) {
    log.error('askProject.err', { projectId, err: err instanceof Error ? err.message : String(err) })
    return false
  } finally {
    asking.delete(projectId)
  }
}

export const folderTrust = (set: StoreSet, get: StoreGet): FolderTrustSlice => ({
  folderAsk: null,

  askFolderTrust: (question) =>
    new Promise((resolve) => {
      get().folderAsk?.answer(false)
      const answer = (trust: boolean): void => {
        set({ folderAsk: null })
        resolve(trust)
      }
      set({ folderAsk: { ...question, answer } })
    }),

  projectTrusted: (projectId) => {
    const project = get().projects.find((p) => p.id === projectId)
    return !window.api.folderQuestion || !project || project.trustedRoot ? true : askProject(set, get, projectId)
  },

  sessionTrusted: (sessionId) => {
    const { sessions, archivedSessions, projectTrusted } = get()
    const session = [...sessions, ...archivedSessions].find((x) => x.id === sessionId)
    return !session || projectTrusted(session.projectId)
  }
})
