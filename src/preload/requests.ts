// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, RequestsApi } from '@shared/protocol'
import { command } from './command'

export const requestCommands: { [K in keyof RequestsApi]: BridgeFn<K> } = {
  listRequests: command('listRequests'),
  refreshRequests: command('refreshRequests'),
  requestsHome: command('requestsHome'),
  openRequest: command('openRequest'),
  branchSignedOut: command('branchSignedOut')
}
