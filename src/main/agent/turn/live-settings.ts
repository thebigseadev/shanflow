// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Query, PermissionMode as SdkPermissionMode } from '@anthropic-ai/claude-agent-sdk'
import type { ModelId, PermissionMode, ThinkingMode } from '@shared/protocol'
import type { PushPromptParams, StartTurnParams } from '../types'
import { logger } from '../../platform/logger'

const tlog = logger('agent/turn')

const LIVE_EFFORT: Record<ThinkingMode, 'low' | 'medium' | 'high' | 'xhigh'> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  extra: 'xhigh',
  max: 'high',
  ultra: 'xhigh',
  persistent: 'xhigh'
}

export const DEFAULT_STYLE = 'default'

type FlagPatch = Parameters<Query['applyFlagSettings']>[0]
type FlagState = { style: string; fast: boolean; dirs: string }
type FlagParams = Pick<PushPromptParams, 'outputStyle' | 'fastMode' | 'extraDirs'>

export type SpawnSettings = Pick<
  StartTurnParams,
  'sessionId' | 'model' | 'permissionMode' | 'outputStyle' | 'fastMode' | 'extraDirs' | 'onModeInEffect'
>

const FROM_SDK_MODE: Partial<Record<SdkPermissionMode, PermissionMode>> = {
  default: 'default',
  acceptEdits: 'acceptEdits',
  plan: 'plan',
  auto: 'auto',
  bypassPermissions: 'bypass'
}

const key = (dirs: string[]): string => JSON.stringify(dirs)

function dirsFlag(dirs: string[]): { permissions: { additionalDirectories: string[] } } {
  return { permissions: { additionalDirectories: dirs } }
}

export class LiveSettings {
  private flags: FlagState
  private mode: PermissionMode
  private requested: ModelId
  private readonly tag: string

  public constructor(
    private readonly handle: () => Query | undefined,
    private readonly spawn: SpawnSettings
  ) {
    this.flags = { style: spawn.outputStyle || DEFAULT_STYLE, fast: spawn.fastMode === true, dirs: key([]) }
    this.mode = spawn.permissionMode
    this.requested = spawn.model
    this.tag = spawn.sessionId.slice(0, 8)
  }

  public permissionMode(): PermissionMode {
    return this.mode
  }

  public model(): ModelId {
    return this.requested
  }

  public seed(): void {
    if (this.spawn.extraDirs?.length) void this.applyFlags({ extraDirs: this.spawn.extraDirs })
    const picked = this.mode
    if (picked === this.spawn.permissionMode) return
    this.mode = this.spawn.permissionMode
    void this.applyLive({ prompt: '', permissionMode: picked })
  }

  public async applyFlags(p: FlagParams): Promise<void> {
    const handle = this.handle()
    if (!handle) return
    const was = this.flags
    const next: FlagState = {
      style: p.outputStyle === undefined ? was.style : p.outputStyle || DEFAULT_STYLE,
      fast: p.fastMode ?? was.fast,
      dirs: p.extraDirs === undefined ? was.dirs : key(p.extraDirs)
    }
    const patch: FlagPatch = {
      ...(next.style !== was.style ? { outputStyle: next.style } : {}),
      ...(next.fast !== was.fast ? { fastMode: next.fast } : {}),
      ...(next.dirs !== was.dirs ? dirsFlag(p.extraDirs!) : {})
    }
    if (!Object.keys(patch).length) return
    this.flags = next
    try {
      await handle.applyFlagSettings(patch)
    } catch (e) {
      this.flags = {
        style: this.flags.style === next.style ? was.style : this.flags.style,
        fast: this.flags.fast === next.fast ? was.fast : this.flags.fast,
        dirs: this.flags.dirs === next.dirs ? was.dirs : this.flags.dirs
      }
      tlog.warn(
        `[${this.tag}] flag settings failed (prompt still delivered): ${e instanceof Error ? e.message : String(e)}`
      )
    }
  }

  public async applyLive(p: PushPromptParams): Promise<void> {
    const before = this.mode
    const permissionMode = this.takesLive(p.permissionMode) ? p.permissionMode : undefined
    if (permissionMode) this.mode = permissionMode
    if (p.model) this.requested = p.model
    for (const r of await Promise.allSettled(this.liveCalls({ ...p, permissionMode }, before))) {
      if (r.status === 'rejected') this.warnLive(r.reason)
    }
  }

  private takesLive(mode: PermissionMode | undefined): boolean {
    return mode !== 'bypass' || this.spawn.permissionMode === 'bypass'
  }

  private liveCalls(p: PushPromptParams, before: PermissionMode): Promise<unknown>[] {
    const handle = this.handle()
    if (!handle) return []
    const calls: Promise<unknown>[] = []
    if (p.model) {
      tlog.info(`[${this.tag}] pushPrompt setModel ${p.model} (was sdkModel=${this.spawn.model})`)
      calls.push(handle.setModel(p.model))
    }
    if (p.permissionMode) calls.push(this.setMode(handle, p.permissionMode, before))
    const flags: FlagPatch = {
      ...(p.thinking ? { effortLevel: LIVE_EFFORT[p.thinking] } : {}),
      ...(p.autoCompactWindow ? { autoCompactWindow: p.autoCompactWindow } : {})
    }
    if (Object.keys(flags).length) calls.push(handle.applyFlagSettings(flags))
    return calls
  }

  private setMode(handle: Query, asked: PermissionMode, before: PermissionMode): Promise<void> {
    const sdkMode = (asked === 'bypass' ? 'bypassPermissions' : asked) as SdkPermissionMode
    return handle.setPermissionMode(sdkMode).then(
      (answer) => this.modeSettled(asked, (answer?.mode && FROM_SDK_MODE[answer.mode]) ?? asked, false),
      (e: unknown) => {
        if (asked !== 'default') this.modeSettled(asked, before, true)
        throw e
      }
    )
  }

  private modeSettled(asked: PermissionMode, mode: PermissionMode, refused: boolean): void {
    if (mode === asked && !refused) return
    if (this.mode === asked) this.mode = mode
    this.spawn.onModeInEffect?.({ mode, asked, refused })
  }

  private warnLive(e: unknown): void {
    tlog.warn(`[${this.tag}] live setter failed (steer still delivered): ${e instanceof Error ? e.message : String(e)}`)
  }
}
