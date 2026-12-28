// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { webContents } from 'electron'
import type { BrowserPort, ToolWindowHooks } from '../../ports'
import type { ElectronToolWindowOptions } from '../../windows/electron-tool-window-host'
import type { BrowserEmbedder } from './browser-embedder'

export function browserToolHooks(browser: BrowserPort, host: BrowserEmbedder): ToolWindowHooks {
  return {
    refusal: (scopes) => scopes.map((s) => browser.window.refusal(s.sessionId)).find((why) => why !== undefined),
    opened: (windowId, scope, push) => {
      const wc = webContents.fromId(windowId)
      if (!wc) return
      browser.window.bind(scope.sessionId, push)
      host.hostWindow(wc, scope.sessionId)
    },
    closing: (scope) => {
      browser.window.takeBack(scope.sessionId)
      browser.window.unbind()
      host.closeWindow()
    }
  }
}

export function browserWindowOptions(browser: BrowserPort, host: BrowserEmbedder): ElectronToolWindowOptions {
  return {
    wire: (wc) => host.guardWindow(wc),
    webPreferences: { webviewTag: true, backgroundThrottling: false },
    blockedKey: (input) => browser.window.blocked({ code: input.code, key: input.key, shift: input.shift, alt: input.alt })
  }
}
