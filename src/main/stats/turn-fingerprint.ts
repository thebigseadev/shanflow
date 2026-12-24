// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { TurnConfig } from '../ports'

export function fingerprintDiff(oldFp: string, newFp: string): string {
  let a: Record<string, unknown>
  let b: Record<string, unknown>
  try {
    a = JSON.parse(oldFp)
    b = JSON.parse(newFp)
  } catch {
    return 'unparseable'
  }
  const trunc = (s: string): string => (s.length > 80 ? `${s.slice(0, 80)}…` : s)
  const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .sort()
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => `${k}: ${trunc(JSON.stringify(a[k]) ?? 'undefined')}→${trunc(JSON.stringify(b[k]) ?? 'undefined')}`)
  return changed.length ? `Δ ${changed.join(' · ')}` : 'no field diff'
}

export function fingerprintTouches(oldFp: string, newFp: string, keys: readonly string[]): boolean {
  try {
    const a = JSON.parse(oldFp) as Record<string, unknown>
    const b = JSON.parse(newFp) as Record<string, unknown>
    return keys.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
  } catch {
    return true
  }
}

export function fingerprintProvider(fp: string): unknown {
  try {
    return (JSON.parse(fp) as Record<string, unknown>).provider
  } catch {
    return undefined
  }
}

const CACHE_NEUTRAL = ['bypass', 'skills', 'enableFileCheckpointing', 'fallbackModel']

export function cachePrefixChanged(oldFp: string, newFp: string): boolean {
  if (oldFp === newFp) return false
  const strip = (fp: string): string => {
    const fields = JSON.parse(fp) as Record<string, unknown>
    for (const k of CACHE_NEUTRAL) delete fields[k]
    return JSON.stringify(fields)
  }
  try {
    return strip(oldFp) !== strip(newFp)
  } catch {
    return true
  }
}

export function isBypassMode(mode: PermissionMode): boolean {
  return mode === 'bypass'
}

function skillsKey(cfg: TurnConfig): unknown {
  if (cfg.skillsOff) return { off: cfg.skillsOff, on: [...(cfg.skills ?? [])].sort() }
  return cfg.skills === undefined ? null : [...cfg.skills]
}

export function turnConfigFingerprint(cfg: TurnConfig): string {
  const user = cfg.userMcpServers ?? {}
  return JSON.stringify({
    bypass: isBypassMode(cfg.permissionMode),
    provider: cfg.provider ?? 'anthropic',
    disallowedMcpTools: [...cfg.disallowedMcpTools].sort(),
    userMcpServers: Object.keys(user)
      .sort()
      .map((name) => [name, user[name]] as const),
    cwd: cfg.cwd,
    enableWorkflows: cfg.enableWorkflows ?? null,
    enableFileCheckpointing: cfg.enableFileCheckpointing ?? null,
    fallbackModel: cfg.fallbackModel ?? null,
    additionalDirectories: cfg.additionalDirectories?.length ? [...cfg.additionalDirectories] : null,
    skills: skillsKey(cfg),
    ...(cfg.rejectedMcpjson?.length ? { rejectedMcpjson: [...cfg.rejectedMcpjson].sort() } : {}),
    ...(cfg.connectorsOff ? { connectorsOff: true } : {}),
    ...(cfg.chrome ? { chrome: true } : {}),
    ...(cfg.chromeExtension ? { chromeExtension: true } : {}),
    ...(cfg.nextStepsOff ? { nextStepsOff: true } : {}),
    ...(cfg.board ? { board: true } : {}),
    ...(cfg.forkedFolderNote ? { forkedFolderNote: cfg.forkedFolderNote } : {}),
    ...(cfg.engine !== 'claude' ? { engine: cfg.engine } : {})
  })
}
