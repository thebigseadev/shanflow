// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { certainPlace, isAway, real, shellGlob, within } from '../folder-paths'
import type { AcpPayload } from './acp-step'
import type { AgyProfile } from './agy-profile'
import { readOnlyCommand } from '../../commands/read-only-command'
import { kindOf, namedPaths, toolRefOf } from './tool-map'

export class ReadFence {
  private readonly roots: string[]

  public constructor(
    folders: readonly string[],
    protected readonly toolNames: AgyProfile['toolNames'],
    private readonly home: string
  ) {
    this.roots = folders.filter(Boolean).map(real)
  }

  public allows(call: AcpPayload): boolean {
    const kind = kindOf(call, this.toolNames)
    if (kind === 'execute') {
      const raw = (call.rawInput ?? {}) as Record<string, unknown>
      const cwd = raw.Cwd ?? raw.cwd ?? raw.working_directory ?? '.'
      const dir = typeof cwd === 'string' ? this.place(cwd) : undefined
      return this.holds(dir) && this.command(call, dir)
    }
    const paths = [this.pathOf(call), ...namedPaths(call)].filter(Boolean)
    return (kind === 'read' || kind === 'search') && paths.length > 0 && paths.every((p) => typeof p === 'string' && this.inside(p))
  }

  public pathOf(call: AcpPayload): string {
    const { args } = toolRefOf(call, this.toolNames)
    const path = args.file_path ?? args.directory_path
    return typeof path === 'string' ? path : ''
  }

  protected command(call: AcpPayload, cwd: string): boolean {
    const line = toolRefOf(call, this.toolNames).args.command_line
    return typeof line === 'string' && readOnlyCommand(line, (p, glob) => glob ? !!shellGlob(p, cwd)?.every((at) => this.holds(at)) : this.inside(p, cwd))
  }

  private inside(path: string, cwd?: string): boolean {
    return this.holds(this.place(path, cwd))
  }

  private place(path: string, cwd = this.roots[0] ?? ''): string | undefined {
    return isAway(path, this.roots) ? undefined : certainPlace(path, cwd, this.home)
  }

  private holds(at: string | undefined): at is string {
    return at !== undefined && this.roots.some((r) => within(r, at))
  }
}
