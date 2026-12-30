// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  CommandName,
  InAppPlacement,
  Placement,
  PlaceToolResult,
  ToolAct,
  ToolPush,
  ToolPlaced,
  ToolScope,
  ToolWindowState,
  ToolWindowTool,
  ToolWindowsEvent
} from '@shared/protocol'
import type { ToolWindowFocus, ToolWindowFrame, ToolWindowFrameStore, ToolWindowHandle, ToolWindowHooks, ToolWindowHost, Ports, UsageCounter } from '../ports'
import { TOOL_PANEL } from '../analytics/usage-dims'
import type { ToolWindowSpec } from './tool-window-specs'

const MAX_BUFFERED_PUSHES = 500

interface HeldWindow {
  tool: ToolWindowTool
  handle: ToolWindowHandle
  scope: ToolScope
  ready: boolean
  buffered: ToolPush[]
}

export interface ToolWindowRegistryDeps {
  host: ToolWindowHost
  frames: ToolWindowFrameStore
  hooks: Partial<Record<ToolWindowTool, ToolWindowHooks>>
  specs: Partial<Record<ToolWindowTool, ToolWindowSpec>>
  emit(event: ToolWindowsEvent): void
  raiseMainWindow(): void
  nameOf?: ((scope: ToolScope) => string | undefined) | undefined
  usage?: UsageCounter | undefined
}

export const scopeName =
  ({ projectStore, sessionStore }: Pick<Ports, 'projectStore' | 'sessionStore'>) =>
  (scope: ToolScope): string | undefined =>
    scope.kind === 'project' ? projectStore.getProject(scope.projectId)?.name : sessionStore.getSession(scope.sessionId)?.title

export function isSameToolScope(a: ToolScope, b: ToolScope): boolean {
  if (a.kind === 'project') return b.kind === 'project' && a.projectId === b.projectId
  return b.kind === 'session' && a.sessionId === b.sessionId
}

export class ToolWindowRegistry {
  private readonly held = new Map<ToolWindowTool, HeldWindow>()
  private readonly windowTools = new Map<number, ToolWindowTool>()

  public constructor(private readonly deps: ToolWindowRegistryDeps) {}

  public getToolWindows(): ToolWindowState[] {
    return [...this.held.values()].map(({ tool, scope }) => ({ tool, scope }))
  }

  public placeTool(tool: ToolWindowTool, scope: ToolScope, placement: Placement, fromWindow?: number): PlaceToolResult {
    const asker = fromWindow === undefined ? undefined : this.windowTools.get(fromWindow)
    if (asker && asker !== tool) return { ok: false, reason: 'A tool window moves only its own tool.' }
    if (placement === 'window') {
      const placed = this.openWindow(tool, scope)
      if (placed.ok) this.deps.usage?.count('panel.opened', { panel: TOOL_PANEL[tool], placement: 'window' })
      return placed
    }
    if (placement === 'popover') return { ok: false, reason: 'The glance is never a window move.' }
    const held = this.held.get(tool)
    if (!held || !isSameToolScope(held.scope, scope)) return { ok: true }
    const refusal = this.refusal(held.tool, [held.scope])
    if (refusal) return { ok: false, reason: refusal }
    this.bringBack(held, placement)
    return { ok: true }
  }

  public pressToolWindow(tool: ToolWindowTool, back: InAppPlacement | undefined, fromWindow?: number): 'raised' | 'returned' {
    const held = this.held.get(tool)
    if (!held) {
      this.announce()
      return 'returned'
    }
    const wasJustIn = fromWindow === held.handle.id || this.deps.host.lostFocusToMain() === held.handle.id
    if (wasJustIn && !this.refusal(held.tool, [held.scope])) {
      this.bringBack(held, back)
      return 'returned'
    }
    held.handle.raise()
    return 'raised'
  }

  public raise(tool: ToolWindowTool, scope: ToolScope, focus?: ToolWindowFocus): boolean {
    const held = this.held.get(tool)
    if (!held || !isSameToolScope(held.scope, scope)) return false
    held.handle.raise(focus)
    return true
  }

  public toMainWindow(act: ToolAct): void {
    this.deps.raiseMainWindow()
    this.deps.emit({ type: 'toolWindows.act', act })
  }

  public toolWindowReady(fromWindow: number): void {
    const held = this.heldByWindow(fromWindow)
    if (!held) return
    held.ready = true
    this.sendBound(held)
    for (const push of held.buffered.splice(0)) held.handle.push(push)
    this.opened(held)
  }

  public pushTo(tool: ToolWindowTool, scope: ToolScope, push: ToolPush): void {
    const held = this.held.get(tool)
    if (!held || !isSameToolScope(held.scope, scope)) return
    if (held.ready) {
      held.handle.push(push)
      return
    }
    held.buffered.push(push)
    if (held.buffered.length > MAX_BUFFERED_PUSHES) held.buffered.shift()
  }

  public commandAllowed(senderId: number, name: CommandName): boolean {
    const tool = this.windowTools.get(senderId)
    return !tool || !!this.deps.specs[tool]?.commands.includes(name)
  }

  public ptyInputAllowed(senderId: number): boolean {
    const tool = this.windowTools.get(senderId)
    return !tool || !!this.deps.specs[tool]?.acceptsPtyInput
  }

  public sendNames(): void {
    for (const held of this.held.values()) if (held.ready) this.sendName(held)
  }

  public closeForSession(sessionId: string): void {
    for (const held of [...this.held.values()])
      if (held.scope.kind === 'session' && held.scope.sessionId === sessionId) held.handle.close()
  }

  public closeForProject(projectId: string): void {
    for (const held of [...this.held.values()])
      if (held.scope.kind === 'project' && held.scope.projectId === projectId) held.handle.close()
  }

  private openWindow(tool: ToolWindowTool, scope: ToolScope): PlaceToolResult {
    const spec = this.deps.specs[tool]
    if (!spec) return { ok: false, reason: 'This tool has no window yet.' }
    if (spec.scopeKind !== scope.kind) return { ok: false, reason: `This tool's window is bound to a ${spec.scopeKind}.` }
    const held = this.held.get(tool)
    const refusal = this.refusal(tool, held ? [held.scope, scope] : [scope])
    if (refusal) return { ok: false, reason: refusal }
    if (!held) this.createWindow(spec, scope)
    else if (!isSameToolScope(held.scope, scope)) this.rebind(held, scope)
    else {
      held.handle.raise()
      return { ok: true }
    }
    this.announce()
    return { ok: true }
  }

  private createWindow(spec: ToolWindowSpec, scope: ToolScope): void {
    const { tool, page, width, height } = spec
    const savedFrame = this.deps.frames.frameOf(tool)
    let entry: HeldWindow | undefined
    const handle = this.deps.host.open(
      { tool, page, width, height, savedFrame },
      { closing: () => entry && this.windowClosing(entry), closed: (frame) => this.windowClosed(tool, handle, frame) }
    )
    entry = { tool, handle, scope, ready: false, buffered: [] }
    this.windowTools.set(handle.id, tool)
    this.held.set(tool, entry)
  }

  private rebind(held: HeldWindow, scope: ToolScope): void {
    held.scope = scope
    held.buffered = []
    if (held.ready) {
      this.sendBound(held)
      this.opened(held)
    }
    held.handle.raise()
  }

  private bringBack(held: HeldWindow, placement: InAppPlacement | undefined): void {
    this.held.delete(held.tool)
    held.handle.close()
    this.announce({ tool: held.tool, scope: held.scope, ...(placement && { placement }) })
  }

  private opened(held: HeldWindow): void {
    this.deps.hooks[held.tool]?.opened?.(held.handle.id, held.scope, (push) => held.handle.push(push))
  }

  private windowClosing(held: HeldWindow): void {
    if (held.ready) this.deps.hooks[held.tool]?.closing?.(held.scope)
  }

  private windowClosed(tool: ToolWindowTool, handle: ToolWindowHandle, frame: ToolWindowFrame): void {
    this.windowTools.delete(handle.id)
    const held = this.held.get(tool)
    if (held?.handle === handle) {
      this.held.delete(tool)
      this.announce()
    }
    this.deps.frames.saveFrame(tool, frame)
  }

  private refusal(tool: ToolWindowTool, scopes: ToolScope[]): string | undefined {
    return this.deps.hooks[tool]?.refusal?.(scopes)
  }

  private sendBound(held: HeldWindow): void {
    held.handle.push({ tool: held.tool, kind: 'bound', scope: held.scope })
    this.sendName(held)
  }

  private sendName({ tool, scope, handle }: HeldWindow): void {
    const name = this.deps.nameOf?.(scope)
    if (name) handle.push({ tool, kind: 'named', name })
  }

  private heldByWindow(windowId: number): HeldWindow | undefined {
    const tool = this.windowTools.get(windowId)
    const held = tool && this.held.get(tool)
    return held && held.handle.id === windowId ? held : undefined
  }

  private announce(placed?: ToolPlaced): void {
    this.deps.emit({ type: 'toolWindows.changed', windows: this.getToolWindows(), ...(placed ? { placed } : {}) })
  }
}
