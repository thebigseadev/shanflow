// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type RequestHost = 'github' | 'gitlab'

export type RequestState = 'open' | 'draft' | 'merged' | 'closed'

export type RequestsUnread = 'no-tool' | 'signed-out' | 'offline'

export interface CreatedRequest {
  url: string
  host: RequestHost
  number: number
  sessionId: string
  projectId: string
  createdAt: number
  title?: string | undefined
  state?: RequestState | undefined
  branch?: string | undefined
}

export type OpenRequest = Pick<CreatedRequest, 'url' | 'host' | 'number' | 'title' | 'state'>

type Hostname = string

export interface CreatedRequests {
  requests: CreatedRequest[]
  unread: Record<Hostname, RequestsUnread | undefined>
}

export type RequestScope = { sessionId: string } | { projectId: string }

export interface RequestsHome {
  host: RequestHost
  url: string
}

export interface SignedOutHost {
  host: RequestHost
  hostname: string
}

export interface RequestsApi {
  listRequests(): Promise<CreatedRequests>
  refreshRequests(scope: RequestScope): Promise<void>
  requestsHome(projectId: string): Promise<RequestsHome | null>
  openRequest(sessionId: string): Promise<OpenRequest | null>
  branchSignedOut(sessionId: string): Promise<SignedOutHost | null>
}

export type RequestsEvent = { type: 'requests.changed' } & CreatedRequests
