// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProcessTable } from '../platform/process-table'

export const DESKTOP_APP = /Codex\.app\/Contents\/MacOS\/Codex(?:\s|$)|\\Codex\.exe"?(?:\s|$)/

export const codexDesktopRunning = (table: ProcessTable): Promise<boolean> =>
  table.list().then(
    (rows) => rows.some((row) => DESKTOP_APP.test(row.command)),
    () => false
  )
