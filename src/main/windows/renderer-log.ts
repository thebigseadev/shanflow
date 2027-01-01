// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { WebContents } from 'electron'
import { logger } from '../platform/logger'

const rlog = logger('renderer')
const place = (lineNumber: number, sourceId: string): string => `(${sourceId}:${lineNumber})`

export function logRenderer(wc: WebContents): void {
  wc.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    const line = `[renderer] ${message}  ${place(lineNumber, sourceId)}`
    if (level === 'error') rlog.error(line)
    else if (level === 'warning') rlog.warn(line)
  })
}

export function logPanelWindow(wc: WebContents): void {
  wc.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    if (level === 'error') rlog.debug(`[panel window] ${message}  ${place(lineNumber, sourceId)}`)
  })
}
