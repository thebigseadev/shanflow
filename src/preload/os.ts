// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, ComputerUseApi, OsApi } from '@shared/protocol'
import { command } from './command'

export const osCommands: { [K in keyof (OsApi & ComputerUseApi)]: BridgeFn<K> } = {
  openComputerPermission: command('openComputerPermission'),
  quitAndReopen: command('quitAndReopen'),
  openInEditor: command('openInEditor'),
  showInFinder: command('showInFinder'),
  showInTerminal: command('showInTerminal'),
  openInBrowser: command('openInBrowser'),
  setKeepAwake: command('setKeepAwake'),
  getAccount: command('getAccount'),
  nativeSession: command('nativeSession'),
  openNativeSession: command('openNativeSession'),
  revealNativeSession: command('revealNativeSession')
}
