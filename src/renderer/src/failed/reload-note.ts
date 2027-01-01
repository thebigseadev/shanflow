// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const KEY = 'reloadedAfterFailing'

export function leaveReloadNote(projectId: string | undefined): void {
  sessionStorage.setItem(KEY, projectId ?? sessionStorage.getItem(KEY) ?? '')
}

export function takeReloadNote(): string | null {
  const projectId = sessionStorage.getItem(KEY)
  sessionStorage.removeItem(KEY)
  return projectId
}
