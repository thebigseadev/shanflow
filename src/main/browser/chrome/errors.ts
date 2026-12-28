// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { EXTENSION_UNAVAILABLE } from '@shared/extension-miss'
import { BrowserToolError, clipPageUrl } from '../errors'

export const chromeError = {
  unavailable: () => new BrowserToolError('browser_unavailable', EXTENSION_UNAVAILABLE),
  notTheirs: (tabId: string) =>
    new BrowserToolError(
      'tab_gone',
      `Tab ${tabId} isn't one of this conversation's tabs. Call tabs_context to list them, or tabs_create to open one.`
    ),
  unsupported: (url: string) =>
    new BrowserToolError('unsupported_address', `Only http and https pages can be used in the user's browser; ${clipPageUrl(url)} can't.`),
  movedAway: (tabId: number, url: string) =>
    new BrowserToolError(
      'needs_access',
      `Tab ${tabId} went to ${clipPageUrl(url)} (an address from the page) while this ran, so it stopped there. If your task needs that site, use the tab again and the user will be asked.`
    ),
  uploadTooBig: (mb: number) =>
    new BrowserToolError('bad_input', `An upload in the user's browser can be up to ${mb} MB in all. Ask the user to add these files themselves.`),
  uploadFailed: () => new BrowserToolError('bad_input', "The page didn't take the files. Ask the user to add them themselves."),
  refused: (message: string) => new BrowserToolError('bad_input', `The browser refused: ${message}`)
}

export const CHROME_CHILD_REFUSAL = "Only the main conversation can use the user's browser. Return what you want done in it."
