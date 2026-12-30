// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'fs'

export const DEBUG_PORT_FILE = {
  darwin: '/etc/shanflow-debug-port',
  win32: 'C:\\Program Files\\shanflow-debug-port'
}

const SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe']

export function refusesDebugPort(
  isPackaged: boolean,
  hasSwitch: (name: string) => boolean,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync
): boolean {
  if (!isPackaged || !SWITCHES.some(hasSwitch)) return false
  return !exists(platform === 'win32' ? DEBUG_PORT_FILE.win32 : DEBUG_PORT_FILE.darwin)
}
