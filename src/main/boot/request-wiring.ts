// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join, resolve } from 'path'
import { readFile } from 'fs/promises'
import { app } from 'electron'
import { sessionRoot, type AgentEvent, type CreatePrResult, type OpenRequest, type PrDraft, type RequestScope, type VcsActionResult } from '@shared/protocol'
import type { Ports } from '../ports'
import { CreateWatch } from '../requests/create-watch'
import { requestLinks } from '../requests/created-links'
import { readHosts } from '../requests/host-read'
import { RequestService } from '../requests/request-service'
import { LookBack } from '../requests/look-back'
import { requestsHomeOf } from '../requests/requests-home'
import { savedCreates } from '../requests/saved-creates'
import { CreatedRequestsStore } from '../store/created-requests'
import { withoutImportCopies } from '../store/import-copies'
import { LookedBackStore } from '../store/looked-back'

type CreatePr = (sessionId: string, draft: PrDraft, onCreated: (output: string) => void) => Promise<VcsActionResult>

export function wireRequests(ports: Pick<Ports, 'sessionStore' | 'projectStore' | 'changes' | 'vcs' | 'transcripts'>, emit: (event: AgentEvent) => void) {
  const service = new RequestService({
    store: new CreatedRequestsStore(join(app.getPath('userData'), 'created-requests.json')),
    read: readHosts,
    emit,
    projectOf: (sessionId) => ports.sessionStore.getSession(sessionId)?.projectId
  })
  const watch = new CreateWatch({
    caught: (sessionId, urls, since) => void service.caught(sessionId, urls, since),
    readOutput: (path) => readFile(path, 'utf8'),
    readScript: async (sessionId, path) => readFile(resolve(sessionRoot(ports.sessionStore.getSession(sessionId)!), path), 'utf8')
  })
  const lookBack = new LookBack({
    ledger: new LookedBackStore(join(app.getPath('userData'), 'requests-looked-back.json')),
    sessions: () => withoutImportCopies(ports.sessionStore.listAllSessions()),
    read: savedCreates(ports.transcripts),
    add: (sessionId, made) => service.found(sessionId, made),
    count: (projectId) => service.count(projectId)
  })
  return {
    tap: (e: AgentEvent) => watch.tap(e),
    forgetProject: (projectId: string) => service.forgetProject(projectId),
    list: () => service.list(),
    refresh: (scope: RequestScope) => {
      void lookBack.run(scope)
      return service.refresh(scope)
    },
    openOn: async (sessionId: string): Promise<OpenRequest | null> => {
      const session = ports.sessionStore.getSession(sessionId)
      const cwd = session && sessionRoot(session)
      const branch = cwd && (await ports.changes.gitBranch(cwd))
      if (!branch) return null
      void service.refresh({ sessionId })
      return service.openOn(sessionId, branch) ?? ports.vcs.openRequest(cwd, branch)
    },
    home: async (projectId: string) => {
      const project = ports.projectStore.getProject(projectId)
      return project ? requestsHomeOf(project.path) : null
    },
    create: async (create: CreatePr, sessionId: string, draft: PrDraft): Promise<CreatePrResult> => {
      const since = Date.now()
      let links: string[] = []
      const result = await create(sessionId, draft, (output) => {
        links = requestLinks(output)
        void service.caught(sessionId, links, since)
      })
      const request = links[0] && service.rowFor(sessionId, links[0])
      return request ? { kind: 'ok', request } : result
    }
  }
}

export type RequestWiring = ReturnType<typeof wireRequests>
