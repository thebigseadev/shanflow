// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { OpenRequest, RequestState } from '@shared/protocol'
import { prHost } from '../review/reviewLogic'
import type { T } from '../../i18n'

const STATE_KEY = {
  open: 'chrome.requests.open',
  draft: 'chrome.requests.draft',
  merged: 'chrome.requests.merged',
  closed: 'chrome.requests.closed'
} as const satisfies Record<RequestState, string>

export const requestNumber = (r: OpenRequest): string => `${r.host === 'gitlab' ? '!' : '#'}${r.number}`

export const requestLabel = (r: OpenRequest, t: T): string =>
  t('chrome.requests.unnamed', { ...prHost(r.host === 'gitlab'), number: requestNumber(r) })

export const requestState = (r: OpenRequest, t: T): string | undefined => r.state && t(STATE_KEY[r.state])
