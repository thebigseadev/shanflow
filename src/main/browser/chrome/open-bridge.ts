// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExtensionStore } from '@shared/protocol'
import { logger } from '../../platform/logger'
import { ChromeBridge } from './bridge'
import type { ExtensionMemory } from './extension-memory'
import { isUsersApp, type BrowserHostRun } from './host-run'
import { browserApp } from './installed-browsers'
import { ownProfileNames } from './own-profile-names'
import type { ProfileRecord } from './profile-book'
import type { StorePages } from './store-pages'

const log = logger('browser/chrome')

export function openChromeBridge(run: BrowserHostRun, folder: string, stores: StorePages | undefined, memory: ExtensionMemory): ChromeBridge {
  const appOf = isUsersApp(run) ? (store: ExtensionStore) => browserApp(store, run) : undefined
  const ownNamesOf = isUsersApp(run) ? (rows: readonly ProfileRecord[]) => ownProfileNames(rows, run) : undefined
  const bridge = new ChromeBridge({ userData: run.userData, folder, memory, stores, appOf, ownNamesOf })
  bridge.start().catch((err: unknown) => log.warn(`can't listen for the browser extension: ${String(err)}`))
  return bridge
}
