// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'node:child_process'
import { withTimeout } from './with-timeout'

const REG = 'C:\\Windows\\System32\\reg.exe'
const DISPLAY_ADAPTERS = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}'
const QUERY = ['query', DISPLAY_ADAPTERS, '/s', '/v', 'MatchingDeviceId']
const PCI_IDS = /MatchingDeviceId\s+REG_SZ\s+PCI\\VEN_([0-9A-F]{4})&DEV_([0-9A-F]{4})/i
const READ_MS = 2_000
const UNREAD = 'unread'

function modelIn(answer: string): string {
  const [, vendor, device] = PCI_IDS.exec(answer) ?? []
  return vendor && device ? `${vendor}:${device}`.toLowerCase() : UNREAD
}

export function readGraphicsModel(): Promise<string> {
  const read = new Promise<string>((resolve) => {
    execFile(REG, QUERY, { timeout: READ_MS, windowsHide: true }, (_error, stdout) => resolve(modelIn(stdout)))
  })
  return withTimeout(read, READ_MS).catch(() => UNREAD)
}
