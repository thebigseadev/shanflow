// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import { NATIVE_HOST_NAME } from '../extension-ids'

export interface HostBrowser {
  readonly name: string
  readonly macDir: string
  readonly winDir: string
  readonly winKey: string
}

export const HOST_BROWSERS: readonly HostBrowser[] = [
  { name: 'Chrome', macDir: 'Library/Application Support/Google/Chrome', winDir: 'Google/Chrome/User Data', winKey: 'Software\\Google\\Chrome' },
  { name: 'Edge', macDir: 'Library/Application Support/Microsoft Edge', winDir: 'Microsoft/Edge/User Data', winKey: 'Software\\Microsoft\\Edge' },
  {
    name: 'Brave',
    macDir: 'Library/Application Support/BraveSoftware/Brave-Browser',
    winDir: 'BraveSoftware/Brave-Browser/User Data',
    winKey: 'Software\\BraveSoftware\\Brave-Browser'
  }
]

export const MANIFEST_NAME = `${NATIVE_HOST_NAME}.json`

export function macBrowserDir(home: string, browser: HostBrowser): string {
  return join(home, browser.macDir)
}

export function macManifestPath(home: string, browser: HostBrowser): string {
  return join(macBrowserDir(home, browser), 'NativeMessagingHosts', MANIFEST_NAME)
}

export function winHostKey(browser: HostBrowser): string {
  return `${browser.winKey}\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`
}
