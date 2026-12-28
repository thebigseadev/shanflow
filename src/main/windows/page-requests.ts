// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { session } from 'electron'

export const namesAnotherComputer = (url: string): boolean => /^file:\/\/(?:[^/]|\/\/)/i.test(url)

export const mayUse = (permission: string, media: readonly string[] = []): boolean =>
  permission === 'media' ? media.length > 0 && media.every((kind) => kind === 'audio') : permission === 'clipboard-sanitized-write'

export function limitAppPages(): void {
  const pages = session.defaultSession
  pages.setPermissionRequestHandler((_wc, permission, answer, details) => answer(mayUse(permission, 'mediaTypes' in details ? details.mediaTypes : [])))
  pages.setPermissionCheckHandler((_wc, permission, _origin, details) => mayUse(permission, details.mediaType ? [details.mediaType] : []))
  pages.webRequest.onBeforeRequest({ urls: ['file://*/*'] }, (details, answer) => answer({ cancel: namesAnotherComputer(details.url) }))
}
