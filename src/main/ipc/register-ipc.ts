// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { CHANNELS, type Api, type CommandName } from '@shared/protocol'
import type { HandlerMap } from './handler-context'
import { isDev } from '../windows/window-shared'
import { isTrustedSenderUrl } from '../windows/web-containment'
import { logger } from '../platform/logger'

const ipcLog = logger('ipc')
type SenderAware =
  | 'enterTimeMachine'
  | 'leaveTimeMachine'
  | 'placeTool'
  | 'pressToolWindow'
  | 'toolWindowReady'
  | 'browserShown'
  | 'popupAppMenu'
  | 'watchViewerFile'
  | 'unwatchViewerFile'
  | 'windowFailed'
const SENDER_AWARE: Partial<Record<CommandName, number>> = {
  enterTimeMachine: 1,
  leaveTimeMachine: 1,
  placeTool: 3,
  pressToolWindow: 2,
  toolWindowReady: 0,
  browserShown: 1,
  popupAppMenu: 1,
  watchViewerFile: 1,
  unwatchViewerFile: 1,
  windowFailed: 1
} satisfies { [K in SenderAware]: Parameters<Api[K]>['length'] }

const SENDS: ReadonlySet<CommandName> = new Set(['sendPrompt', 'runCommand', 'sendQueuedNow', 'deliverInbound'])
const sends = (name: CommandName, args: unknown[]): boolean => SENDS.has(name) || (name === 'setQueuePaused' && args[1] !== true)

export interface SenderPolicy {
  commandAllowed(senderId: number, name: CommandName): boolean
  ptyInputAllowed(senderId: number): boolean
}

export function registerIpcChannels(
  handlers: HandlerMap,
  ptyInput: (msg: unknown, senderId: number) => void,
  senders: SenderPolicy,
  sessionTrusted: (sessionId: string) => boolean
): void {
  ipcMain.handle(CHANNELS.invoke, async (event, name: CommandName, args: unknown[]) => {
    if (!isTrustedSender(event, `invoke '${name}'`)) throw new Error('Rejected: untrusted sender frame')
    if (!senders.commandAllowed(event.sender.id, name)) {
      ipcLog.error(`rejected invoke '${name}': not on this tool window's list`)
      throw new Error(`Rejected: '${name}' is not on this window's list`)
    }
    if (sends(name, args) && !sessionTrusted(args[0] as string)) throw new Error(`Rejected: '${name}' in a project that is not trusted yet`)
    const handler = handlers[name]
    if (!handler) throw new Error(`Unknown command: ${name}`)
    const call = handler as (...a: unknown[]) => unknown
    const arity = SENDER_AWARE[name]
    if (arity === undefined) return call(...args)
    return call(...Array.from({ length: arity }, (_, i) => args[i]), event.sender)
  })
  ipcMain.on(CHANNELS.ptyInput, (event, msg: unknown) => {
    if (isTrustedSender(event, 'ptyInput') && senders.ptyInputAllowed(event.sender.id)) ptyInput(msg, event.sender.id)
  })
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent, what: string): boolean {
  const url = event.senderFrame?.url
  if (isTrustedSenderUrl(url, isDev, process.env['ELECTRON_RENDERER_URL'])) return true
  ipcLog.error(`rejected ${what} from untrusted frame: ${url ?? '<none>'}`)
  return false
}
