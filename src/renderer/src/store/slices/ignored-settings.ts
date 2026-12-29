// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendItem, nextId } from '../helpers'
import type { EventHandlers } from './kit'

export const ignoredSettingsEvents: EventHandlers<'settings.ignored'> = {
  'settings.ignored': (set, _get, { sessionId, settings }) =>
    appendItem(set, sessionId, { id: nextId(), role: 'notice', notice: { kind: 'settings-ignored', settings } })
}
