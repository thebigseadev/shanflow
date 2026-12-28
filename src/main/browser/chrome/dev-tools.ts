// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { BROWSER_VIEWPORTS, type BrowserViewport } from '@shared/protocol'
import { browserError } from '../errors'
import { pageSource } from '../cdp/page-reader'
import { readConsoleMessages, readNetworkRequests } from '../tools/devtools-tools'
import { resizeWindow } from '../tools/resize-tool'
import { javascriptTool } from '../tools/script-tool'
import { fileUpload } from '../tools/upload-tool'
import { fileToUpload } from '../upload-files'
import { isLocalPage, originOf, readTabConsole, readTabRequests, resizeTab, runTabScript, uploadToTab } from './tab-page'
import { op, spec, tabId, tabNumber, type ChromeToolSpec, type Input } from './tool-spec'
import { chromeError } from './errors'

const DEFAULT_LIMIT = 100
const UPLOAD_MB = 50

const RESIZE_SHAPE = { ...resizeWindow.shape, tabId }

function viewportOf(input: Input<typeof RESIZE_SHAPE>): BrowserViewport | null {
  const { preset, width, height } = input
  if (width !== undefined) return height === undefined ? { width } : { width, height }
  if (height !== undefined) throw browserError.badInput('height needs a width; give both, or a preset.')
  return preset === undefined || preset === 'fit' ? null : { ...BROWSER_VIEWPORTS[preset], preset }
}

export const DEV_TOOLS: readonly ChromeToolSpec[] = [
  spec({
    name: 'javascript_tool',
    title: 'Run a script in a local tab',
    readOnly: false,
    shape: { ...javascriptTool.shape, tabId },
    planSafe: () => false,
    run: async (tabs, call, input) => {
      const seen = await tabs.peek(call.sessionId, tabNumber(input.tabId), call.signal)
      if (!seen) throw chromeError.notTheirs(String(input.tabId))
      if (!isLocalPage(seen.url)) throw browserError.scriptLocalOnly(originOf(seen.url))
      const page = await op(tabs, call, input.tabId)
      if (!call.bypass && (await call.askScript({ host: pageSource(page.tab.url), code: input.text })) === 'deny') {
        throw browserError.scriptDeclined()
      }
      return { text: await runTabScript(page, input.text) }
    }
  }),
  spec({
    name: 'file_upload',
    title: 'Upload a file in a tab',
    readOnly: false,
    shape: { ...fileUpload.shape, tabId },
    planSafe: () => false,
    run: async (tabs, call, input) => {
      const files = await Promise.all(input.paths.map(fileToUpload))
      const paths = files.map((f) => f.path)
      if (files.reduce((sum, { size }) => sum + size, 0) > UPLOAD_MB * 1024 * 1024) throw chromeError.uploadTooBig(UPLOAD_MB)
      const page = await op(tabs, call, input.tabId)
      if ((await call.askUpload({ host: pageSource(page.tab.url), paths })) === 'deny') throw browserError.uploadDeclined()
      return { text: await uploadToTab(page, input.ref, paths) }
    }
  }),
  spec({
    name: 'read_console_messages',
    title: "Read a tab's console",
    readOnly: true,
    shape: { ...readConsoleMessages.shape, tabId },
    planSafe: () => true,
    run: async (tabs, call, input) => {
      const page = await op(tabs, call, input.tabId)
      const q = { onlyErrors: input.onlyErrors ?? false, pattern: input.pattern, limit: input.limit ?? DEFAULT_LIMIT }
      return { text: await readTabConsole(page, q) }
    }
  }),
  spec({
    name: 'read_network_requests',
    title: "Read a tab's requests",
    readOnly: true,
    shape: { ...readNetworkRequests.shape, tabId },
    planSafe: () => true,
    run: async (tabs, call, input) => {
      const page = await op(tabs, call, input.tabId)
      const q = { urlPattern: input.urlPattern, requestId: input.requestId, limit: input.limit ?? DEFAULT_LIMIT }
      return { text: readTabRequests(tabs, page, q) }
    }
  }),
  spec({
    name: 'resize_window',
    title: "Resize a tab's viewport",
    readOnly: false,
    shape: RESIZE_SHAPE,
    planSafe: () => true,
    run: async (tabs, call, input) => {
      const size = viewportOf(input)
      return { text: await resizeTab(await op(tabs, call, input.tabId), size) }
    }
  })
]
