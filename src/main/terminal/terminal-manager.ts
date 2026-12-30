// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, sep } from 'path'
import type { OpenTerminalResult, TerminalBacklog, TerminalInfo, TerminalSnapshot } from '../../shared/protocol'
import { excerptTerminal } from '../../shared/terminal-output'
import type { Pty, PtyCommand, PtyProcess } from '../ports'
import { logger } from '../platform/logger'
import { parsePtyInput } from './pty-input'
import { ScreenMirror } from './screen-mirror'
import { ShellMarks } from './shell-marks'
import { startFailed } from './start-failure'
import { TerminalOutput, type TerminalHost } from './terminal-output'
import { typingAfter } from './typing-guard'
import type { TerminalHome } from './terminal-home'
import { busyShells, type BusyShell } from './busy-shells'
import type { CommandEnd, TerminalEntry } from './terminal-entry'

export type { TerminalHost }
export type { TerminalEntry, CommandEnd } from './terminal-entry'

const tlog = logger('terminal')

const MAX_LIVE_PER_PROJECT = 6
const POLL_MS = 1000
const QUIET_MS = 5000
const AGENT_GRID = { cols: 120, rows: 30 }

export class TerminalManager {
  private readonly terminals = new Map<string, TerminalEntry>()
  private seq = 0
  private poll: NodeJS.Timeout | null = null

  public constructor(
    private readonly pty: Pty,
    private readonly host: TerminalHost
  ) {}

  public open(home: TerminalHome, sessionId: string, cols: number, rows: number): OpenTerminalResult {
    return this.spawn({ ...home, sessionId }, { cols, rows })
  }

  public openForAgent(home: TerminalHome, sessionId: string, name?: string): OpenTerminalResult {
    const res = this.spawn({ ...home, sessionId }, AGENT_GRID, { agent: name?.trim() || undefined })
    const entry = 'terminalId' in res && this.terminals.get(res.terminalId)
    if (entry) this.host.emit({ terminalId: res.terminalId, kind: 'opened', info: this.info(res.terminalId, entry) })
    return res
  }

  public runCommand(owner: string, cwd: string, grid: { cols: number; rows: number }, run: { command: PtyCommand; onEnd?: (end: CommandEnd) => void }): OpenTerminalResult {
    return this.spawn({ projectId: owner, sessionId: owner, cwd }, grid, { command: run.command, onEnd: run.onEnd })
  }
  public runListed(home: TerminalHome, sessionId: string, command: PtyCommand, name: string): OpenTerminalResult {
    const res = this.spawn({ ...home, sessionId }, AGENT_GRID, { command, onEnd: undefined })
    if ('terminalId' in res) this.rename(res.terminalId, name)
    return res
  }

  private spawn(
    home: TerminalHome & { sessionId: string },
    grid: { cols: number; rows: number },
    by?: { agent: string | undefined } | { command: PtyCommand; onEnd: ((end: CommandEnd) => void) | undefined }
  ): OpenTerminalResult {
    const agent = by && 'agent' in by ? { name: by.agent } : undefined
    const command = by && 'command' in by ? by.command : undefined
    const onEnd = by && 'command' in by ? by.onEnd : undefined
    if (!this.pty.available) return { unavailable: true, reason: 'no-pty' }
    const { projectId, sessionId, cwd } = home
    if (this.live(projectId).length >= MAX_LIVE_PER_PROJECT) return { unavailable: true, reason: 'limit' }
    let proc: PtyProcess
    try {
      proc = this.pty.spawn({ cwd, ...grid, ...(command && { command }) })
    } catch (e) {
      return startFailed(command ? command.file : 'shell', cwd, e)
    }
    const terminalId = command ? `${projectId}-${++this.seq}` : `term-${++this.seq}`
    const screen = new ScreenMirror(grid.cols, grid.rows)
    const entry: TerminalEntry = {
      pty: proc,
      out: new TerminalOutput(terminalId, proc, this.host),
      screen,
      marks: new ShellMarks(screen, () => this.refresh(terminalId, entry)),
      projectId,
      sessionId,
      cwd,
      worktree: home.worktree,
      openedByAgent: agent !== undefined,
      name: agent?.name ?? this.defaultName(projectId, cwd),
      busy: false,
      tracked: false,
      typing: false,
      keyedAt: 0
    }
    this.terminals.set(terminalId, entry)
    proc.onData((data) => {
      entry.out.push(data)
      entry.screen.write(data)
    })
    proc.onExit((code) => {
      const closed = this.terminals.get(terminalId) !== entry
      this.exited(terminalId, entry, code)
      onEnd?.({ code, closed, text: () => excerptTerminal(entry.out.snapshot()).text })
    })
    this.startPolling()
    this.host.roster?.(projectId)
    return { terminalId }
  }

  private exited(terminalId: string, entry: TerminalEntry, code: number | null): void {
    if (this.terminals.get(terminalId) !== entry) return
    entry.out.flush()
    entry.out.dispose()
    entry.exit = { code }
    entry.busy = false
    this.host.emit({ terminalId, kind: 'exit', exitCode: code })
    entry.screen.changed()
  }

  private defaultName(projectId: string, cwd: string): string {
    const base = basename(cwd) || 'shell'
    const taken = new Set(this.list(projectId).map((t) => t.name))
    if (!taken.has(base)) return base
    let n = 2
    while (taken.has(`${base} · ${n}`)) n++
    return `${base} · ${n}`
  }

  private live(projectId?: string): TerminalEntry[] {
    return [...this.terminals.values()].filter((e) => !e.exit && (projectId === undefined || e.projectId === projectId))
  }

  private startPolling(): void {
    if (this.poll) return
    this.poll = setInterval(() => this.tick(), POLL_MS)
    this.poll.unref?.()
  }

  private stopPolling(): void {
    if (this.poll) clearInterval(this.poll)
    this.poll = null
  }

  private tick(): void {
    const now = Date.now()
    let anyLive = false
    for (const [terminalId, e] of this.terminals) {
      if (e.exit) continue
      anyLive = true
      e.out.checkStall(now)
      this.refresh(terminalId, e, now)
    }
    if (!anyLive) this.stopPolling()
  }

  private refresh(terminalId: string, e: TerminalEntry, now = Date.now()): void {
    if (e.exit) return
    const tracked = e.marks.tracked
    const foreground = tracked ? e.marks.running : e.pty.busy()
    if (foreground) e.typing = false
    const busy = foreground ?? e.out.printedWithin(QUIET_MS, now)
    if (busy === e.busy && tracked === e.tracked) return
    e.busy = busy
    e.tracked = tracked
    this.host.emit({ terminalId, kind: 'state', busy, ...(tracked && { tracked: true as const }) })
  }

  public list(projectId: string): TerminalInfo[] {
    return this.entries(projectId).map(([terminalId, e]) => this.info(terminalId, e))
  }

  public projectOf(terminalId: string): string | undefined {
    return this.terminals.get(terminalId)?.projectId
  }

  public entry(projectId: string, terminalId: string): TerminalEntry | undefined {
    const e = this.terminals.get(terminalId)
    return e?.projectId === projectId ? e : undefined
  }

  public entries(projectId: string): Array<[string, TerminalEntry]> {
    return [...this.terminals].filter(([, e]) => e.projectId === projectId)
  }

  private info(terminalId: string, e: TerminalEntry): TerminalInfo {
    return {
      terminalId,
      projectId: e.projectId,
      sessionId: e.sessionId,
      name: e.name,
      cwd: e.cwd,
      ...(e.worktree && { worktree: e.worktree }),
      busy: e.busy,
      ...(e.exit && { exit: e.exit }),
      ...(e.openedByAgent && { openedByAgent: true as const }),
      ...(e.marks.tracked && { tracked: true as const })
    }
  }

  public attach(terminalId: string): TerminalBacklog | null {
    return this.terminals.get(terminalId)?.out.attach() ?? null
  }

  public lastLink(terminalId: string, offers: (url: string) => boolean = () => true): string | null {
    const lines = this.terminals.get(terminalId)?.screen.lines({ row: 0, col: 0 }) ?? []
    return lines.map((l) => l.text).join('\n').match(/https:\/\/[^\s'"<>]+/g)?.filter(offers).at(-1) ?? null
  }

  public snapshot(terminalId: string): TerminalSnapshot | null {
    const e = this.terminals.get(terminalId)
    return e ? { cwd: e.cwd, excerpt: excerptTerminal(e.out.snapshot()) } : null
  }

  public async foregroundCommand(terminalId: string): Promise<string | null> {
    const entry = this.terminals.get(terminalId)
    if (!entry || entry.exit) return null
    return (await entry.pty.foregroundCommand()) ?? null
  }

  public busyCount(): number {
    return this.live().filter((e) => e.busy).length
  }

  public busyShells(): Promise<BusyShell[]> {
    return busyShells(this.terminals)
  }

  public nameOf(terminalId: string): string | undefined {
    return this.terminals.get(terminalId)?.name
  }

  public rename(terminalId: string, name: string): void {
    const entry = this.terminals.get(terminalId)
    const trimmed = name.trim()
    if (!entry || !trimmed) return
    entry.name = trimmed
    this.host.roster?.(entry.projectId)
  }

  public input(raw: unknown): void {
    const msg = parsePtyInput(raw)
    const entry = msg && this.terminals.get(msg.terminalId)
    if (!msg || !entry || entry.exit) return
    if (msg.kind === 'data') {
      entry.typing = typingAfter(entry.typing, msg.data)
      entry.keyedAt = Date.now()
      entry.pty.write(msg.data)
    } else if (msg.kind === 'resize') {
      try { entry.pty.resize(msg.cols, msg.rows) } catch (e) { tlog.debug(`resize ignored: ${e instanceof Error ? e.message : e}`) }
      entry.screen.resize(msg.cols, msg.rows)
    } else entry.out.ack(msg.chars)
  }

  public rendererGone(): void {
    this.detachWhere(() => true)
  }

  public detachWhere(ofProject: (projectId: string) => boolean): void {
    for (const e of this.terminals.values()) if (ofProject(e.projectId)) e.out.detach()
  }

  public close(terminalId: string): void {
    const entry = this.terminals.get(terminalId)
    if (!entry) return
    this.terminals.delete(terminalId)
    this.host.roster?.(entry.projectId)
    const exited = entry.exit
    entry.exit ??= { code: null }
    entry.screen.changed()
    entry.screen.dispose()
    if (exited) return
    entry.out.flush()
    entry.out.dispose()
    entry.pty.kill()
  }

  public closeIn(projectId: string, folder?: string): void {
    for (const [id, e] of this.entries(projectId)) if (!folder || within(e.cwd, folder)) this.close(id)
  }

  public disposeAll(): void {
    for (const id of [...this.terminals.keys()]) this.close(id)
    this.stopPolling()
  }
}

const within = (path: string, folder: string): boolean => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep)
