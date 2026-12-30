// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CLAUDE_SIGN_IN_TERMINAL, isSignInTerminal, SIGN_IN_GRID, type PtyData, type TerminalInfo } from '@shared/protocol'
import type { TerminalFactory, TerminalHandle } from './xtermHandle'
import { trace } from '../../lib/trace'
import { getT } from '../../../i18n'

const log = trace('terminal')

const ACK_BATCH = 16 * 1024

type Drawable = Extract<PtyData, { kind: 'data' | 'exit' }>

interface HostEntry {
  el: HTMLDivElement
  handle: TerminalHandle
  selection: string
  queue: Drawable[] | null
  seq: number
  drawn: number
  ended: boolean
  cols: number
  rows: number
  unhookKeys: () => void
  unhookSelection: () => void
}

const hosts = new Map<string, HostEntry>()

export interface TermGrid {
  cols: number
  rows: number
}

const exitWatchers = new Map<string, (code: number | null) => void>()

export function onTermExit(terminalId: string, cb: (code: number | null) => void): () => void {
  exitWatchers.set(terminalId, cb)
  return () => void exitWatchers.delete(terminalId)
}

const listeners = new Set<() => void>()
const notify = (): void => listeners.forEach((l) => l())

export function subscribeTermHosts(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function exitLabel(code: number | null): string {
  if (code == null) return 'Exited'
  return code === 137 ? 'Exited 137 · out of memory' : `Exited ${code}`
}

export function exitTitle(code: number | null): string {
  if (code == null) return getT()('files.terminal.exit.none')
  return code === 137 ? getT()('files.terminal.exit.oom') : getT()('files.terminal.exit.code', { code: String(code) })
}

function amberInk(): string {
  const hex = getComputedStyle(document.documentElement).getPropertyValue('--term-accent').trim()
  const n = parseInt(hex.slice(1), 16)
  return Number.isNaN(n) ? '\x1b[33m' : `\x1b[38;2;${n >> 16};${(n >> 8) & 255};${n & 255}m`
}

function exitLine(code: number | null): string {
  const clean = code == null || code === 0
  const words = code === 137 ? 'Killed · exit 137 · out of memory' : exitLabel(code)
  return `\r\n${clean ? '\x1b[2m' : amberInk()}${words} · scrollback kept\x1b[0m\r\n`
}

export function getTermSelection(terminalId: string): string {
  return hosts.get(terminalId)?.selection ?? ''
}

export const termHandle = (terminalId: string): TerminalHandle | undefined => hosts.get(terminalId)?.handle

const ack = (terminalId: string, chars: number): void => window.api.sendPtyInput({ terminalId, kind: 'ack', chars })

export interface TermHostsBinding {
  listen(dispatch: (msg: PtyData) => void): void
  state(terminalId: string, patch: Partial<Pick<TerminalInfo, 'busy' | 'exit' | 'tracked'>>): void
  exitOf(terminalId: string): TerminalInfo['exit']
}

let binding: TermHostsBinding = { listen: () => {}, state: () => {}, exitOf: () => undefined }

export function bindTermHosts(b: TermHostsBinding): void {
  binding = b
}

function draw(terminalId: string, entry: HostEntry, msg: Drawable): void {
  if (msg.kind === 'exit') return writeExit(terminalId, entry, msg.exitCode)
  if (msg.seq <= entry.seq) return ack(terminalId, msg.data.length)
  entry.seq = msg.seq
  const n = msg.data.length
  entry.handle.write(msg.data, () => {
    entry.drawn += n
    if (entry.drawn < ACK_BATCH) return
    ack(terminalId, entry.drawn)
    entry.drawn = 0
  })
}

function writeExit(terminalId: string, entry: HostEntry, code: number | null): void {
  if (entry.ended || terminalId.startsWith(CLAUDE_SIGN_IN_TERMINAL)) return
  entry.ended = true
  entry.handle.write(exitLine(code))
}

function dispatch(msg: PtyData): void {
  const { terminalId } = msg
  if (msg.kind === 'opened' || msg.kind === 'reveal') return
  if (msg.kind === 'state') return binding.state(terminalId, { busy: msg.busy, ...(msg.tracked && { tracked: msg.tracked }) })
  if (msg.kind === 'exit') {
    log('pty.exit', { terminalId, exitCode: msg.exitCode })
    binding.state(terminalId, { busy: false, exit: { code: msg.exitCode } })
    exitWatchers.get(terminalId)?.(msg.exitCode)
  }
  const entry = hosts.get(terminalId)
  if (!entry) {
    if (msg.kind === 'data') ack(terminalId, msg.data.length)
  } else if (entry.queue) entry.queue.push(msg)
  else draw(terminalId, entry, msg)
}

let dispatching = false
export function ensurePtyDispatch(): void {
  if (dispatching) return
  dispatching = true
  binding.listen(dispatch)
}

async function replay(terminalId: string, entry: HostEntry): Promise<void> {
  const backlog = await window.api.attachTerminal(terminalId).catch(() => null)
  if (hosts.get(terminalId) !== entry) return
  if (backlog) {
    entry.handle.write(backlog.data)
    entry.seq = backlog.seq
  }
  const queued = entry.queue ?? []
  entry.queue = null
  for (const msg of queued) draw(terminalId, entry, msg)
  const exit = binding.exitOf(terminalId)
  if (exit) writeExit(terminalId, entry, exit.code)
}

function openHost(terminalId: string, entry: HostEntry): void {
  log('host.create', { terminalId })
  entry.handle.mount(entry.el)
  entry.unhookKeys = entry.handle.onData((data) => window.api.sendPtyInput({ terminalId, kind: 'data', data }))
  entry.unhookSelection = entry.handle.onSelectionChange(() => {
    entry.selection = entry.handle.getSelection()
    notify()
  })
  void replay(terminalId, entry)
}

export function attachHost(terminalId: string, container: HTMLElement, factory: TerminalFactory, grid?: TermGrid): TerminalHandle {
  ensurePtyDispatch()
  const existing = hosts.get(terminalId)
  const entry = existing ?? { ...newHost(factory), ...grid }
  hosts.set(terminalId, entry)
  container.appendChild(entry.el)
  if (!existing) openHost(terminalId, entry)
  refitHost(terminalId)
  return entry.handle
}

function newHost(factory: TerminalFactory): HostEntry {
  const el = document.createElement('div')
  el.className = 'term-host'
  return {
    el,
    handle: factory(),
    selection: '',
    queue: [],
    seq: 0,
    drawn: 0,
    ended: false,
    cols: 0,
    rows: 0,
    unhookKeys: () => {},
    unhookSelection: () => {}
  }
}

export function detachHost(terminalId: string, container: HTMLElement): void {
  const entry = hosts.get(terminalId)
  if (entry && entry.el.parentNode === container) container.removeChild(entry.el)
}

export function refitHost(terminalId: string): void {
  const entry = hosts.get(terminalId)
  if (!entry) return
  const signIn = isSignInTerminal(terminalId)
  const { cols, rows } = entry.handle.fit(signIn ? (entry.cols ? { cols: entry.cols, rows: entry.rows } : SIGN_IN_GRID) : undefined)
  if (cols <= 0 || rows <= 0 || (cols === entry.cols && rows === entry.rows)) return
  entry.cols = cols
  entry.rows = rows
  if (signIn) return
  log('pty.resize', { terminalId, cols, rows })
  window.api.sendPtyInput({ terminalId, kind: 'resize', cols, rows })
}

export function disposeHost(terminalId: string): void {
  const entry = hosts.get(terminalId)
  if (!entry) return
  log('host.dispose', { terminalId })
  entry.unhookKeys()
  entry.unhookSelection()
  entry.handle.dispose()
  hosts.delete(terminalId)
  notify()
}

export function disposeHostsWhere(drop: (terminalId: string) => boolean): void {
  for (const terminalId of [...hosts.keys()]) if (drop(terminalId)) disposeHost(terminalId)
}

const quiet = new Set<string>()

export function showQuietly(terminalId: string): void {
  quiet.add(terminalId)
}

export function takeQuiet(terminalId: string): boolean {
  return quiet.delete(terminalId)
}

export function focusHost(terminalId: string): boolean {
  const entry = hosts.get(terminalId)
  if (!entry) return false
  entry.handle.focus()
  return true
}

export function hostFocused(terminalId: string): boolean {
  return hosts.get(terminalId)?.el.contains(document.activeElement) === true
}

export const dispatchPty = dispatch
